package trails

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

// Fixtures : deux sentiers courts, l'un au départ de Chamonix (45.92, 6.87),
// l'autre 20 km plus au nord-ouest.
const fixturesSQL = `
INSERT INTO trails (osm_relation_id, slug, name, ref, description, geom, geom_simplified,
	length_m, ascent_m, descent_m, duration_est_min, effort_level, elevation_profile)
VALUES
 (101, 'balcon-de-chamonix-101', 'Balcon de Chamonix', 'PR', 'Belle boucle familiale.',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  2500, 300, 300, 90, 1, '[[0,1000],[1250,1200],[2500,1000]]'),
 (102, 'tour-des-fiz-102', 'Tour des Fiz', NULL, '',
  ST_GeomFromText('MULTILINESTRING((6.65 46.05,6.66 46.06))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.65 46.05,6.66 46.06))', 4326),
  14000, 1200, 1200, 420, 4, '[[0,1400],[14000,1400]]')
`

func newTestStore(t *testing.T) (*PgStore, *pgxpool.Pool) {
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
	return NewPgStore(pool), pool
}

func TestListNearOrdersByDistance(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()

	// Depuis Chamonix : le Balcon d'abord, le Tour des Fiz ensuite.
	list, err := store.List(ctx, &Near{Lat: 45.92, Lng: 6.87}, "", nil, 10)
	if err != nil {
		t.Fatalf("List : %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("len = %d, attendu 2", len(list))
	}
	if list[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("premier = %s, attendu le sentier le plus proche", list[0].Slug)
	}
	if list[0].DistanceM == nil || *list[0].DistanceM > 500 {
		t.Fatalf("distance au Balcon inattendue : %v", list[0].DistanceM)
	}
	// Le point de départ alimente les marqueurs de la carte.
	if list[0].StartLat == nil || list[0].StartLng == nil {
		t.Fatalf("point de départ manquant : %+v", list[0])
	}
	if *list[0].StartLat != 45.92 || *list[0].StartLng != 6.87 {
		t.Fatalf("départ = (%v, %v), attendu (45.92, 6.87)", *list[0].StartLat, *list[0].StartLng)
	}
	if list[1].DistanceM == nil || *list[1].DistanceM < 15_000 {
		t.Fatalf("distance au Tour des Fiz inattendue : %v", list[1].DistanceM)
	}
}

func TestListFullTextSearch(t *testing.T) {
	store, _ := newTestStore(t)
	list, err := store.List(context.Background(), nil, "fiz", nil, 10)
	if err != nil {
		t.Fatalf("List : %v", err)
	}
	if len(list) != 1 || list[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("recherche 'fiz' : %+v", list)
	}
}

func TestListFiltersByEffort(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()

	easy, err := store.List(ctx, nil, "", []int{1, 2}, 10)
	if err != nil {
		t.Fatalf("List efforts 1-2 : %v", err)
	}
	if len(easy) != 1 || easy[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("efforts 1-2 : %+v", easy)
	}

	hard, err := store.List(ctx, nil, "", []int{4, 5}, 10)
	if err != nil {
		t.Fatalf("List efforts 4-5 : %v", err)
	}
	if len(hard) != 1 || hard[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("efforts 4-5 : %+v", hard)
	}

	// Filtres combinés avec near : tri par distance conservé.
	both, err := store.List(ctx, &Near{Lat: 45.92, Lng: 6.87}, "", []int{1, 4}, 10)
	if err != nil || len(both) != 2 || both[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("near + efforts : %+v, %v", both, err)
	}
}

func TestDetailIncludesDescription(t *testing.T) {
	store, _ := newTestStore(t)
	detail, err := store.GetBySlug(context.Background(), "balcon-de-chamonix-101")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if detail.Description != "Belle boucle familiale." {
		t.Fatalf("description = %q", detail.Description)
	}
}

func TestGetBySlugReturnsGeometryAndProfile(t *testing.T) {
	store, _ := newTestStore(t)
	detail, err := store.GetBySlug(context.Background(), "balcon-de-chamonix-101")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if detail.Name != "Balcon de Chamonix" || detail.LengthM != 2500 {
		t.Fatalf("détail inattendu : %+v", detail)
	}
	var geom struct {
		Type        string          `json:"type"`
		Coordinates [][][2]float64 `json:"coordinates"`
	}
	if err := json.Unmarshal(detail.GeometryGeoJSON, &geom); err != nil {
		t.Fatalf("géométrie non GeoJSON : %v", err)
	}
	if geom.Type != "MultiLineString" || len(geom.Coordinates[0]) != 3 {
		t.Fatalf("géométrie inattendue : %+v", geom)
	}
	if len(detail.ElevationProfile) != 3 {
		t.Fatalf("profil altimétrique inattendu : %v", detail.ElevationProfile)
	}
}

func TestGetBySlugUnknownReturnsNotFound(t *testing.T) {
	store, _ := newTestStore(t)
	if _, err := store.GetBySlug(context.Background(), "inconnu"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, attendu ErrNotFound", err)
	}
}

func TestSavedTrailsLifecycle(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	var userID string
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email) VALUES ('marie@example.org') RETURNING id`,
	).Scan(&userID); err != nil {
		t.Fatalf("user : %v", err)
	}
	var trailID string
	if err := pool.QueryRow(ctx,
		`SELECT id FROM trails WHERE slug = 'balcon-de-chamonix-101'`,
	).Scan(&trailID); err != nil {
		t.Fatalf("trail : %v", err)
	}

	// Sauvegarde (idempotente), liste, retrait.
	if err := store.Save(ctx, userID, trailID); err != nil {
		t.Fatalf("Save : %v", err)
	}
	if err := store.Save(ctx, userID, trailID); err != nil {
		t.Fatalf("Save (2e, idempotent) : %v", err)
	}
	saved, err := store.ListSaved(ctx, userID)
	if err != nil {
		t.Fatalf("ListSaved : %v", err)
	}
	if len(saved) != 1 || saved[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("sauvegardés : %+v", saved)
	}
	if err := store.Unsave(ctx, userID, trailID); err != nil {
		t.Fatalf("Unsave : %v", err)
	}
	saved, err = store.ListSaved(ctx, userID)
	if err != nil || len(saved) != 0 {
		t.Fatalf("après retrait : %+v, %v", saved, err)
	}

	// Sauvegarder un sentier inexistant → ErrNotFound.
	if err := store.Save(ctx, userID, "00000000-0000-0000-0000-000000000000"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, attendu ErrNotFound", err)
	}
}
