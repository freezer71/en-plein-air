package zones

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

// Fixtures : un sentier public au départ de Chamonix, une trace privée sur le
// même secteur, une zone interdite qui les chevauche tous les deux, une zone
// réglementée qui ne croise que le public, et une zone loin de tout.
const fixturesSQL = `
INSERT INTO users (id, email) VALUES ('11111111-1111-1111-1111-111111111111', 'rando@example.fr');

INSERT INTO trails (osm_relation_id, slug, name, geom, geom_simplified,
	length_m, ascent_m, descent_m, duration_est_min, effort_level)
VALUES
 (201, 'balcon-public-201', 'Balcon public',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  2500, 300, 300, 90, 1);

INSERT INTO trails (owner_id, visibility, slug, name, geom, geom_simplified,
	length_m, ascent_m, descent_m, duration_est_min, effort_level)
VALUES
 ('11111111-1111-1111-1111-111111111111', 'private', 'trace-privee-1', 'Trace privée',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925))', 4326),
  1200, 150, 150, 45, 1);

INSERT INTO zones_bivouac (id_mnhn, type, statut, nom_site, regle, geom, geom_simplified)
VALUES
 ('FR9900001', 'rnn', 'interdit', 'Réserve du test',
  'Bivouac et camping interdits.',
  ST_GeomFromText('MULTIPOLYGON(((6.86 45.91,6.90 45.91,6.90 45.94,6.86 45.94,6.86 45.91)))', 4326),
  ST_GeomFromText('MULTIPOLYGON(((6.86 45.91,6.90 45.91,6.90 45.94,6.86 45.94,6.86 45.91)))', 4326)),
 ('FR9900002', 'apb', 'reglemente', 'Biotope du test',
  'Vérifier l''arrêté.',
  ST_GeomFromText('MULTIPOLYGON(((6.885 45.928,6.895 45.928,6.895 45.935,6.885 45.935,6.885 45.928)))', 4326),
  ST_GeomFromText('MULTIPOLYGON(((6.885 45.928,6.895 45.928,6.895 45.935,6.885 45.935,6.885 45.928)))', 4326)),
 ('FR9900003', 'rnn', 'interdit', 'Réserve lointaine',
  'Bivouac et camping interdits.',
  ST_GeomFromText('MULTIPOLYGON(((2.0 48.0,2.1 48.0,2.1 48.1,2.0 48.1,2.0 48.0)))', 4326),
  ST_GeomFromText('MULTIPOLYGON(((2.0 48.0,2.1 48.0,2.1 48.1,2.0 48.1,2.0 48.0)))', 4326))
`

func newTestStore(t *testing.T) *PgStore {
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
	for _, stmt := range []string{`TRUNCATE users CASCADE`, `TRUNCATE trails CASCADE`,
		`TRUNCATE zones_bivouac`, fixturesSQL} {
		if _, err := sqlDB.Exec(stmt); err != nil {
			t.Fatalf("fixtures : %v", err)
		}
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("pool : %v", err)
	}
	t.Cleanup(pool.Close)
	return NewPgStore(pool)
}

func TestFeaturesByBBox(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()

	// Emprise Chamonix : la réserve et le biotope, pas la zone lointaine.
	features, err := store.FeaturesByBBox(ctx, BBox{MinLng: 6.7, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.1})
	if err != nil {
		t.Fatalf("FeaturesByBBox : %v", err)
	}
	if len(features) != 2 {
		t.Fatalf("%d features, attendu 2", len(features))
	}
	// Tri par aire décroissante : la réserve (grande) avant le biotope.
	if features[0].NomSite != "Réserve du test" || features[1].NomSite != "Biotope du test" {
		t.Fatalf("ordre inattendu : %s puis %s", features[0].NomSite, features[1].NomSite)
	}
	var geom struct {
		Type string `json:"type"`
	}
	if err := json.Unmarshal(features[0].Geometry, &geom); err != nil || geom.Type != "MultiPolygon" {
		t.Fatalf("géométrie GeoJSON invalide : %v / %s", err, features[0].Geometry)
	}

	// Emprise vide de zone.
	features, err = store.FeaturesByBBox(ctx, BBox{MinLng: -1.0, MinLat: 43.0, MaxLng: -0.5, MaxLat: 43.5})
	if err != nil || len(features) != 0 {
		t.Fatalf("emprise vide : %v / %d features", err, len(features))
	}
}

func TestZonesForTrailVerdictLePlusRestrictif(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()

	zs, err := store.ZonesForTrail(ctx, "balcon-public-201", "")
	if err != nil {
		t.Fatalf("ZonesForTrail : %v", err)
	}
	// Le tracé public croise la réserve ET le biotope, l'interdit d'abord.
	if len(zs) != 2 || zs[0].Statut != StatutInterdit || zs[1].Statut != StatutReglemente {
		t.Fatalf("zones inattendues : %+v", zs)
	}
	if Verdict(zs) != "interdit" {
		t.Fatalf("verdict = %q, attendu interdit", Verdict(zs))
	}
}

func TestZonesForTrailVisibilitePrivee(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()

	// Anonyme : la trace privée n'existe pas pour lui.
	if _, err := store.ZonesForTrail(ctx, "trace-privee-1", ""); !errors.Is(err, ErrTrailNotFound) {
		t.Fatalf("anonyme : err = %v, attendu ErrTrailNotFound", err)
	}
	// Un autre utilisateur : pareil.
	autre := "22222222-2222-2222-2222-222222222222"
	if _, err := store.ZonesForTrail(ctx, "trace-privee-1", autre); !errors.Is(err, ErrTrailNotFound) {
		t.Fatalf("autre : err = %v, attendu ErrTrailNotFound", err)
	}
	// Le propriétaire voit son verdict.
	zs, err := store.ZonesForTrail(ctx, "trace-privee-1", "11111111-1111-1111-1111-111111111111")
	if err != nil {
		t.Fatalf("propriétaire : %v", err)
	}
	if len(zs) != 1 || zs[0].NomSite != "Réserve du test" {
		t.Fatalf("zones du propriétaire : %+v", zs)
	}
}

func TestZonesForTrailSlugInconnu(t *testing.T) {
	store := newTestStore(t)
	if _, err := store.ZonesForTrail(context.Background(), "n-existe-pas", ""); !errors.Is(err, ErrTrailNotFound) {
		t.Fatalf("err = %v, attendu ErrTrailNotFound", err)
	}
}

func TestReplaceLayerUpsertEtPurge(t *testing.T) {
	store := newTestStore(t)
	ctx := context.Background()

	carre := json.RawMessage(`{"type":"MultiPolygon","coordinates":[[[[5.0,44.0],[5.1,44.0],[5.1,44.1],[5.0,44.1],[5.0,44.0]]]]}`)
	degeneree := json.RawMessage(`{"type":"Point","coordinates":[5.0,44.0]}`)

	// Premier remplacement : une zone valide, une dégénérée (écartée).
	up, del, err := store.ReplaceLayer(ctx, TypeRNR, []ZoneUpsert{
		{IDMnhn: "FR8800001", Type: TypeRNR, Statut: StatutInterdit, NomSite: "RNR une",
			Regle: "Interdit.", Geometry: carre},
		{IDMnhn: "FR8800002", Type: TypeRNR, Statut: StatutInterdit, NomSite: "RNR point",
			Regle: "Interdit.", Geometry: degeneree},
	})
	if err != nil {
		t.Fatalf("ReplaceLayer : %v", err)
	}
	if up != 1 || del != 0 {
		t.Fatalf("up=%d del=%d, attendu 1/0 (la géométrie dégénérée est écartée)", up, del)
	}

	// Second remplacement : la zone une disparaît de l'amont, une deux arrive.
	up, del, err = store.ReplaceLayer(ctx, TypeRNR, []ZoneUpsert{
		{IDMnhn: "FR8800003", Type: TypeRNR, Statut: StatutInterdit, NomSite: "RNR deux",
			Regle: "Interdit.", Geometry: carre},
	})
	if err != nil {
		t.Fatalf("ReplaceLayer 2 : %v", err)
	}
	if up != 1 || del != 1 {
		t.Fatalf("up=%d del=%d, attendu 1/1", up, del)
	}

	// Les autres types ne sont jamais touchés par la purge d'un type.
	features, err := store.FeaturesByBBox(ctx, BBox{MinLng: 6.7, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.1})
	if err != nil || len(features) != 2 {
		t.Fatalf("les zones rnn/apb des fixtures ont bougé : %v / %d", err, len(features))
	}
}

func TestParseBBox(t *testing.T) {
	cases := []struct {
		raw string
		ok  bool
	}{
		{"6.7,45.8,7.0,46.1", true},
		{"", false},
		{"6.7,45.8,7.0", false},
		{"a,b,c,d", false},
		{"7.0,45.8,6.7,46.1", false},   // min > max
		{"-190,45.8,7.0,46.1", false},  // hors WGS84
		{"-5.0,41.0,9.0,51.5", false},  // France entière : trop étendu
	}
	for _, c := range cases {
		_, err := parseBBox(c.raw)
		if ok := err == nil; ok != c.ok {
			t.Errorf("parseBBox(%q) : err=%v, attendu ok=%v", c.raw, err, c.ok)
		}
	}
}
