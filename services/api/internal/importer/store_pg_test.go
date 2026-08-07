package importer

import (
	"context"
	"database/sql"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"enpleinair/api/internal/seed"
)

// Fixtures : deux sentiers catalogue dans la zone purgée (osm 201 et 202),
// un sentier catalogue hors zone (osm 204, lat 50) et une trace utilisateur
// (owner_id non NULL, osm NULL) dans la zone.
const fixturesSQL = `
INSERT INTO users (id, email) VALUES
 ('00000000-0000-0000-0000-000000000001', 'rando@example.fr');
INSERT INTO trails (osm_relation_id, slug, name, description, geom, geom_simplified, length_m) VALUES
 (201, 'balcon-201', 'Balcon', '',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326), 2500),
 (202, 'crete-202', 'Crête', '',
  ST_GeomFromText('MULTILINESTRING((6.70 45.95,6.72 45.96))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.70 45.95,6.72 45.96))', 4326), 3000),
 (204, 'plaine-204', 'Plaine du Nord', '',
  ST_GeomFromText('MULTILINESTRING((3.00 50.00,3.02 50.01))', 4326),
  ST_GeomFromText('MULTILINESTRING((3.00 50.00,3.02 50.01))', 4326), 4000);
INSERT INTO trails (owner_id, visibility, slug, name, description, geom, geom_simplified, length_m) VALUES
 ('00000000-0000-0000-0000-000000000001', 'public', 'trace-perso', 'Ma trace', '',
  ST_GeomFromText('MULTILINESTRING((6.80 45.90,6.82 45.91))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.80 45.90,6.82 45.91))', 4326), 5000);
`

func newTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL absente : test d'intégration skippé")
	}
	sqlDB, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatalf("ouverture : %v", err)
	}
	t.Cleanup(func() { _ = sqlDB.Close() })
	goose.SetLogger(goose.NopLogger())
	if err := goose.SetDialect("postgres"); err != nil {
		t.Fatalf("goose : %v", err)
	}
	if err := goose.Up(sqlDB, "../../migrations"); err != nil {
		t.Fatalf("migrations : %v", err)
	}
	for _, stmt := range []string{`TRUNCATE users CASCADE`, `TRUNCATE trails CASCADE`, fixturesSQL} {
		if _, err := sqlDB.Exec(stmt); err != nil {
			t.Fatalf("fixtures : %v", err)
		}
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("pool : %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func chamonixBox() BBox { return BBox{45.5, 6.5, 46.2, 7.2} }

func lineFixture() []seed.Point {
	return []seed.Point{{Lat: 45.92, Lng: 6.87}, {Lat: 45.925, Lng: 6.88}, {Lat: 45.93, Lng: 6.89}}
}

// closedLoopFixture est un tracé fermé : départ et arrivée à quelques
// dizaines de mètres l'un de l'autre (bien en-deçà du seuil de 500 m).
func closedLoopFixture() []seed.Point {
	return []seed.Point{
		{Lat: 45.90, Lng: 6.90}, {Lat: 45.93, Lng: 6.93}, {Lat: 45.9004, Lng: 6.90},
	}
}

// TestUpsertTrailComputesIsLoop vérifie que la colonne générée `is_loop`
// suit `geom` sur l'ON CONFLICT de l'import : un ré-upsert du même
// osm_relation_id avec un tracé ouvert doit repasser is_loop à false. La
// colonne étant générée en base, ce test protège surtout contre une
// régression du côté SQL (ex. écriture de geom qui ne déclanche pas le
// recalcul), pas du code Go de UpsertTrail qui n'a rien à faire de spécial.
func TestUpsertTrailComputesIsLoop(t *testing.T) {
	pool := newTestPool(t)
	store := NewStore(pool)
	ctx := context.Background()

	id, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 301, Name: "Boucle du lac", Line: closedLoopFixture(),
		LengthM: 7000, AscentM: 400, DescentM: 400, DurationMin: 150, Effort: 2,
		Profile: [][2]float64{{0, 1000}, {7000, 1000}},
	})
	if err != nil {
		t.Fatalf("upsert fermé : %v", err)
	}
	var isLoop bool
	if err := pool.QueryRow(ctx, `SELECT is_loop FROM trails WHERE id = $1`, id).Scan(&isLoop); err != nil {
		t.Fatalf("lecture is_loop : %v", err)
	}
	if !isLoop {
		t.Fatalf("is_loop = false après import fermé, attendu true")
	}

	// Ré-upsert du même osm_relation_id avec un tracé ouvert (lineFixture) :
	// l'ON CONFLICT met à jour geom, is_loop doit suivre.
	if _, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 301, Name: "Boucle du lac", Line: lineFixture(),
		LengthM: 8000, AscentM: 900, DescentM: 900, DurationMin: 300, Effort: 3,
		Profile: [][2]float64{{0, 1400}, {8000, 2300}},
	}); err != nil {
		t.Fatalf("ré-upsert ouvert : %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT is_loop FROM trails WHERE id = $1`, id).Scan(&isLoop); err != nil {
		t.Fatalf("lecture is_loop après ré-upsert : %v", err)
	}
	if isLoop {
		t.Fatalf("is_loop = true après ré-upsert ouvert, attendu false")
	}
}

func TestPgUpsertPuisPurge(t *testing.T) {
	pool := newTestPool(t)
	store := NewStore(pool)
	ctx := context.Background()

	// Ré-import de 201 : mise à jour en place (même ligne, nouveau nom).
	id201, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 201, Name: "Balcon de Chamonix", Ref: "GR 5", Description: "Belle boucle.",
		Line: lineFixture(), LengthM: 2600, AscentM: 300, DescentM: 300,
		DurationMin: 95, Effort: 1, Profile: [][2]float64{{0, 1000}, {2600, 1100}},
	})
	if err != nil {
		t.Fatalf("upsert 201 : %v", err)
	}
	var name string
	if err := pool.QueryRow(ctx, `SELECT name FROM trails WHERE osm_relation_id = 201`).Scan(&name); err != nil || name != "Balcon de Chamonix" {
		t.Fatalf("201 : name=%q err=%v", name, err)
	}

	// Nouveau sentier 203.
	if _, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 203, Name: "Lac Blanc", Line: lineFixture(),
		LengthM: 8000, AscentM: 900, DescentM: 900, DurationMin: 300, Effort: 3,
		Profile: [][2]float64{{0, 1400}, {8000, 2300}},
	}); err != nil {
		t.Fatalf("upsert 203 : %v", err)
	}

	// Purge : 202 (catalogue, dans la zone, absent de kept) est soft-supprimé ;
	// 201/203 (kept), 204 (hors zone) et la trace utilisateur sont intacts.
	n, err := store.PurgeMissing(ctx, []BBox{chamonixBox()}, []int64{201, 203})
	if err != nil {
		t.Fatalf("purge : %v", err)
	}
	if n != 1 {
		t.Fatalf("purgés = %d, attendu 1", n)
	}
	var deleted int
	if err := pool.QueryRow(ctx,
		`SELECT count(*) FROM trails WHERE deleted_at IS NOT NULL`).Scan(&deleted); err != nil || deleted != 1 {
		t.Fatalf("soft-supprimés = %d (err %v), attendu 1", deleted, err)
	}
	var slug string
	if err := pool.QueryRow(ctx,
		`SELECT slug FROM trails WHERE deleted_at IS NOT NULL`).Scan(&slug); err != nil || slug != "crete-202" {
		t.Fatalf("purgé = %q (err %v), attendu crete-202", slug, err)
	}

	// Ré-import de 202 : le soft-delete est levé.
	if _, err := store.UpsertTrail(ctx, TrailInput{
		OSMID: 202, Name: "Crête des Aiguilles", Line: lineFixture(),
		LengthM: 3100, AscentM: 200, DescentM: 200, DurationMin: 70, Effort: 1,
		Profile: [][2]float64{{0, 1200}, {3100, 1400}},
	}); err != nil {
		t.Fatalf("ré-import 202 : %v", err)
	}
	if err := pool.QueryRow(ctx,
		`SELECT count(*) FROM trails WHERE deleted_at IS NOT NULL`).Scan(&deleted); err != nil || deleted != 0 {
		t.Fatalf("après ré-import : soft-supprimés = %d (err %v), attendu 0", deleted, err)
	}
	_ = id201

	// Garde-fou : kept vide → aucune purge (panne amont généralisée).
	n, err = store.PurgeMissing(ctx, []BBox{chamonixBox()}, nil)
	if err != nil || n != 0 {
		t.Fatalf("kept vide : n=%d err=%v, attendu 0/nil", n, err)
	}
}
