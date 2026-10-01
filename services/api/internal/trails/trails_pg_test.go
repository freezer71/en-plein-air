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
	// zones_bivouac n'a pas de FK vers trails : sans TRUNCATE explicite, les
	// fixtures du package zones (posées sur le même secteur de Chamonix)
	// filtreraient les spots bivouac de ces tests au gré de l'ordre d'exécution.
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
	return NewPgStore(pool), pool
}

func TestListNearOrdersByDistance(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()

	// Depuis Chamonix : le Balcon d'abord, le Tour des Fiz ensuite.
	list, err := store.List(ctx, ListParams{Near: &Near{Lat: 45.92, Lng: 6.87}, Limit: 10})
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

func TestListNearWithRadiusExcludesFarTrails(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()
	near := &Near{Lat: 45.92, Lng: 6.87}

	// 5 km : seul le Balcon (le Tour des Fiz est à ~20 km).
	bounded, err := store.List(ctx, ListParams{Near: near, RadiusM: 5_000, Limit: 10})
	if err != nil {
		t.Fatalf("List radius 5 km : %v", err)
	}
	if len(bounded) != 1 || bounded[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("radius 5 km : %+v", bounded)
	}

	// 100 km (plafond) : les deux.
	wide, err := store.List(ctx, ListParams{Near: near, RadiusM: 100_000, Limit: 10})
	if err != nil || len(wide) != 2 {
		t.Fatalf("radius 100 km : %+v, %v", wide, err)
	}

	// 0 = sans borne : comportement historique.
	unbounded, err := store.List(ctx, ListParams{Near: near, Limit: 10})
	if err != nil || len(unbounded) != 2 {
		t.Fatalf("sans radius : %+v, %v", unbounded, err)
	}

	// Sous le plancher : clampé à 1 km, le Balcon (< 500 m) reste visible.
	floor, err := store.List(ctx, ListParams{Near: near, RadiusM: 50, Limit: 10})
	if err != nil || len(floor) != 1 || floor[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("radius clampé au plancher : %+v, %v", floor, err)
	}
}

func TestListPaginatesWithStableOrder(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()

	// Branche near (tri par distance) : pages de 1, disjointes et couvrantes.
	near := &Near{Lat: 45.92, Lng: 6.87}
	wantByDistance := []string{"balcon-de-chamonix-101", "tour-des-fiz-102"}
	for i, want := range wantByDistance {
		page, err := store.List(ctx, ListParams{Near: near, Limit: 1, Offset: i})
		if err != nil || len(page) != 1 || page[0].Slug != want {
			t.Fatalf("near offset %d : %+v, %v (attendu %s)", i, page, err, want)
		}
	}
	empty, err := store.List(ctx, ListParams{Near: near, Limit: 1, Offset: 2})
	if err != nil || len(empty) != 0 {
		t.Fatalf("near offset 2 : %+v, %v (attendu vide)", empty, err)
	}

	// Branche nom (tri alphabétique) : Balcon avant Tour.
	wantByName := []string{"balcon-de-chamonix-101", "tour-des-fiz-102"}
	for i, want := range wantByName {
		page, err := store.List(ctx, ListParams{Limit: 1, Offset: i})
		if err != nil || len(page) != 1 || page[0].Slug != want {
			t.Fatalf("nom offset %d : %+v, %v (attendu %s)", i, page, err, want)
		}
	}
}

func TestListFullTextSearch(t *testing.T) {
	store, _ := newTestStore(t)
	list, err := store.List(context.Background(), ListParams{Q: "fiz", Limit: 10})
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

	easy, err := store.List(ctx, ListParams{Efforts: []int{1, 2}, Limit: 10})
	if err != nil {
		t.Fatalf("List efforts 1-2 : %v", err)
	}
	if len(easy) != 1 || easy[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("efforts 1-2 : %+v", easy)
	}

	hard, err := store.List(ctx, ListParams{Efforts: []int{4, 5}, Limit: 10})
	if err != nil {
		t.Fatalf("List efforts 4-5 : %v", err)
	}
	if len(hard) != 1 || hard[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("efforts 4-5 : %+v", hard)
	}

	// Filtres combinés avec near : tri par distance conservé.
	both, err := store.List(ctx, ListParams{Near: &Near{Lat: 45.92, Lng: 6.87}, Efforts: []int{1, 4}, Limit: 10})
	if err != nil || len(both) != 2 || both[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("near + efforts : %+v, %v", both, err)
	}
}

// TestListFiltersByLength vérifie le filtre `Length` (min et max) sur les
// trois branches SQL de List (sans critère géo, near, bbox) : c'est là que
// le recalage des index `$n` se joue, d'où la répétition explicite.
func TestListFiltersByLength(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()
	near := &Near{Lat: 45.92, Lng: 6.87}
	bbox := &BBox{MinLng: 6.5, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.2}

	branches := []struct {
		name  string
		build func(l IntRange) ListParams
	}{
		{"sans", func(l IntRange) ListParams { return ListParams{Length: l, Limit: 10} }},
		{"near", func(l IntRange) ListParams { return ListParams{Near: near, Length: l, Limit: 10} }},
		{"bbox", func(l IntRange) ListParams { return ListParams{BBox: bbox, Length: l} }},
	}

	for _, b := range branches {
		// lmin=5000 : exclut le Balcon (2 500 m), garde le Tour des Fiz (14 000 m).
		min, err := store.List(ctx, b.build(IntRange{Min: 5_000}))
		if err != nil {
			t.Fatalf("%s lmin=5000 : %v", b.name, err)
		}
		if len(min) != 1 || min[0].Slug != "tour-des-fiz-102" {
			t.Fatalf("%s lmin=5000 : %+v", b.name, min)
		}

		// lmax=5000 : garde le Balcon, exclut le Tour des Fiz.
		max, err := store.List(ctx, b.build(IntRange{Max: 5_000}))
		if err != nil {
			t.Fatalf("%s lmax=5000 : %v", b.name, err)
		}
		if len(max) != 1 || max[0].Slug != "balcon-de-chamonix-101" {
			t.Fatalf("%s lmax=5000 : %+v", b.name, max)
		}

		// Sans borne (0) : les deux, comportement historique.
		all, err := store.List(ctx, b.build(IntRange{}))
		if err != nil || len(all) != 2 {
			t.Fatalf("%s sans borne : %+v, %v", b.name, all, err)
		}
	}
}

// TestListFiltersByDurationExcludesNull couvre le cas d'une durée inconnue
// en base (traces GPX importées sans estimation) : un sentier à
// `duration_est_min` NULL doit être exclu dès qu'un filtre borné sur la
// durée est actif (comparaison SQL avec NULL, ni vraie ni fausse), qu'il
// soit filtré par `dmin` ou `dmax`. La branche `near` est exercée ici pour
// vérifier le recalage des index sur cette branche également.
func TestListFiltersByDurationExcludesNull(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()
	near := &Near{Lat: 45.92, Lng: 6.87}

	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m, ascent_m)
		VALUES ('sentier-duree-inconnue-105', 'Sentier durée inconnue', '',
			ST_GeomFromText('MULTILINESTRING((6.80 45.80,6.81 45.81))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.80 45.80,6.81 45.81))', 4326), 3000, 200)`); err != nil {
		t.Fatalf("fixture durée inconnue : %v", err)
	}

	// Sans filtre durée : les trois sentiers, y compris celui à durée NULL.
	all, err := store.List(ctx, ListParams{Limit: 10})
	if err != nil || len(all) != 3 {
		t.Fatalf("sans filtre durée : %+v, %v", all, err)
	}

	// dmax=120 : le Balcon (90 min) passe, le Tour des Fiz (420 min) et le
	// sentier à durée NULL sont exclus.
	short, err := store.List(ctx, ListParams{Duration: IntRange{Max: 120}, Limit: 10})
	if err != nil {
		t.Fatalf("List dmax=120 : %v", err)
	}
	if len(short) != 1 || short[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("dmax=120 : %+v", short)
	}

	// dmin=400, branche near : seul le Tour des Fiz (420 min) passe, le
	// sentier à durée NULL reste exclu.
	long, err := store.List(ctx, ListParams{Near: near, Duration: IntRange{Min: 400}, Limit: 10})
	if err != nil {
		t.Fatalf("List near dmin=400 : %v", err)
	}
	if len(long) != 1 || long[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("near dmin=400 : %+v", long)
	}
}

// TestListFiltersByAscent vérifie le filtre `Ascent` (min et max), y
// compris sur la branche bbox pour couvrir le recalage des index sur cette
// branche.
func TestListFiltersByAscent(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()
	bbox := &BBox{MinLng: 6.5, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.2}

	// amax=500 : le Balcon (300 m D+) passe, le Tour des Fiz (1 200 m) exclu.
	low, err := store.List(ctx, ListParams{Ascent: IntRange{Max: 500}, Limit: 10})
	if err != nil {
		t.Fatalf("List amax=500 : %v", err)
	}
	if len(low) != 1 || low[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("amax=500 : %+v", low)
	}

	// amin=1000, branche bbox : seul le Tour des Fiz passe.
	high, err := store.List(ctx, ListParams{BBox: bbox, Ascent: IntRange{Min: 1_000}})
	if err != nil {
		t.Fatalf("List bbox amin=1000 : %v", err)
	}
	if len(high) != 1 || high[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("bbox amin=1000 : %+v", high)
	}
}

// TestListFiltersByLoop réutilise le pattern de fixture de
// TestListExposesIsLoop (sentier fermé inséré dans le test) pour vérifier
// le filtre `Loop` : `nil` = indifférent, `&true`/`&false` filtrent sur
// `is_loop`. La branche near est exercée pour couvrir son recalage d'index.
func TestListFiltersByLoop(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()
	near := &Near{Lat: 45.92, Lng: 6.87}

	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m)
		VALUES ('boucle-du-lac-103', 'Boucle du lac', '',
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326), 7000)`); err != nil {
		t.Fatalf("fixture boucle : %v", err)
	}

	trueVal, falseVal := true, false

	loops, err := store.List(ctx, ListParams{Loop: &trueVal, Limit: 10})
	if err != nil {
		t.Fatalf("List loop=true : %v", err)
	}
	if len(loops) != 1 || loops[0].Slug != "boucle-du-lac-103" {
		t.Fatalf("loop=true : %+v", loops)
	}

	open, err := store.List(ctx, ListParams{Near: near, Loop: &falseVal, Limit: 10})
	if err != nil {
		t.Fatalf("List near loop=false : %v", err)
	}
	if len(open) != 2 {
		t.Fatalf("near loop=false : %+v", open)
	}

	all, err := store.List(ctx, ListParams{Limit: 10})
	if err != nil || len(all) != 3 {
		t.Fatalf("loop nil : %+v, %v", all, err)
	}
}

func TestDetailIncludesDescription(t *testing.T) {
	store, _ := newTestStore(t)
	detail, err := store.GetBySlug(context.Background(), "balcon-de-chamonix-101", "")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if detail.Description != "Belle boucle familiale." {
		t.Fatalf("description = %q", detail.Description)
	}
}

func TestGetBySlugReturnsGeometryAndProfile(t *testing.T) {
	store, _ := newTestStore(t)
	detail, err := store.GetBySlug(context.Background(), "balcon-de-chamonix-101", "")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if detail.Name != "Balcon de Chamonix" || detail.LengthM != 2500 {
		t.Fatalf("détail inattendu : %+v", detail)
	}
	var geom struct {
		Type        string         `json:"type"`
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
	if _, err := store.GetBySlug(context.Background(), "inconnu", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, attendu ErrNotFound", err)
	}
}

func TestListBBox(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	// Une trace privée DANS l'emprise : ne doit jamais sortir en mode bbox.
	if _, err := pool.Exec(ctx, `
		INSERT INTO users (id, email) VALUES
		 ('00000000-0000-0000-0000-000000000002', 'privee@example.fr');
		INSERT INTO trails (owner_id, visibility, slug, name, description,
			geom, geom_simplified, length_m)
		VALUES ('00000000-0000-0000-0000-000000000002', 'private',
			'trace-privee-bbox', 'Trace privée', '',
			ST_GeomFromText('MULTILINESTRING((6.88 45.93,6.89 45.94))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.88 45.93,6.89 45.94))', 4326), 9000)`); err != nil {
		t.Fatalf("fixture privée : %v", err)
	}

	// Emprise couvrant les deux sentiers publics : tri par longueur
	// décroissante (Tour des Fiz 14 km avant Balcon 2,5 km), privé exclu.
	list, err := store.List(ctx, ListParams{
		BBox: &BBox{MinLng: 6.5, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.2},
	}.normalize())
	if err != nil {
		t.Fatalf("List bbox : %v", err)
	}
	if len(list) != 2 || list[0].Slug != "tour-des-fiz-102" || list[1].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("attendu [tour-des-fiz-102, balcon-de-chamonix-101], reçu %+v", list)
	}

	// Emprise ne couvrant que le Balcon : le Tour des Fiz sort du résultat.
	list, err = store.List(ctx, ListParams{
		BBox: &BBox{MinLng: 6.8, MinLat: 45.9, MaxLng: 6.95, MaxLat: 45.96},
	}.normalize())
	if err != nil {
		t.Fatalf("List bbox restreinte : %v", err)
	}
	if len(list) != 1 || list[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("attendu [balcon-de-chamonix-101], reçu %+v", list)
	}

	// Filtre effort combiné : niveau 4 (Tour des Fiz) seul.
	list, err = store.List(ctx, ListParams{
		BBox:    &BBox{MinLng: 6.5, MinLat: 45.8, MaxLng: 7.0, MaxLat: 46.2},
		Efforts: []int{4},
	}.normalize())
	if err != nil {
		t.Fatalf("List bbox+effort : %v", err)
	}
	if len(list) != 1 || list[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("attendu [tour-des-fiz-102], reçu %+v", list)
	}
}

// TestListExposesIsLoop vérifie que la colonne générée `is_loop` est exposée
// sur List : un sentier fermé (départ/arrivée à moins de 500 m) est marqué
// boucle, les fixtures ouvertes (101/102) ne le sont pas. Le sentier fermé
// est inséré ici et non dans fixturesSQL : des tests existants assertent
// `len == 2` sur les fixtures.
func TestListExposesIsLoop(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m)
		VALUES ('boucle-du-lac-103', 'Boucle du lac', '',
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326), 7000)`); err != nil {
		t.Fatalf("fixture boucle : %v", err)
	}

	list, err := store.List(ctx, ListParams{Limit: 10})
	if err != nil {
		t.Fatalf("List : %v", err)
	}
	byName := map[string]Summary{}
	for _, s := range list {
		byName[s.Slug] = s
	}
	if len(list) != 3 {
		t.Fatalf("len = %d, attendu 3", len(list))
	}
	if !byName["boucle-du-lac-103"].IsLoop {
		t.Fatalf("boucle-du-lac-103 : IsLoop = false, attendu true")
	}
	if byName["balcon-de-chamonix-101"].IsLoop {
		t.Fatalf("balcon-de-chamonix-101 : IsLoop = true, attendu false (tracé ouvert)")
	}
	if byName["tour-des-fiz-102"].IsLoop {
		t.Fatalf("tour-des-fiz-102 : IsLoop = true, attendu false (tracé ouvert)")
	}
}

// TestGetBySlugExposesIsLoop vérifie que le détail (GetBySlug, qui a sa
// propre liste de colonnes SELECT distincte de summaryColumns) expose
// également `isLoop`.
func TestGetBySlugExposesIsLoop(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m)
		VALUES ('boucle-du-lac-103', 'Boucle du lac', '',
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326), 7000)`); err != nil {
		t.Fatalf("fixture boucle : %v", err)
	}

	loop, err := store.GetBySlug(ctx, "boucle-du-lac-103", "")
	if err != nil {
		t.Fatalf("GetBySlug boucle : %v", err)
	}
	if !loop.IsLoop {
		t.Fatalf("boucle-du-lac-103 : IsLoop = false, attendu true")
	}

	open, err := store.GetBySlug(ctx, "balcon-de-chamonix-101", "")
	if err != nil {
		t.Fatalf("GetBySlug balcon : %v", err)
	}
	if open.IsLoop {
		t.Fatalf("balcon-de-chamonix-101 : IsLoop = true, attendu false (tracé ouvert)")
	}
}

// TestIsLoopHandlesDisjointMultiLineStringSegments couvre le cas où
// ST_LineMerge ne parvient pas à fusionner les tronçons du tracé en un seul
// LineString (deux tronçons disjoints qui ne se touchent nulle part) : le
// résultat reste un MultiLineString, sur lequel ST_EndPoint renvoie NULL
// (asymétrie avec ST_StartPoint, qui renvoie le premier point du premier
// tronçon) — d'où l'usage de ST_GeometryN dans la migration pour ramener
// systématiquement départ et arrivée à un LineString. Ici, départ global
// (6.90, 45.90) et arrivée globale (6.9005, 45.9004) sont à ~50 m l'un de
// l'autre : is_loop doit être true malgré les deux tronçons disjoints.
func TestIsLoopHandlesDisjointMultiLineStringSegments(t *testing.T) {
	_, pool := newTestStore(t)
	ctx := context.Background()

	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m)
		VALUES ('boucle-deux-troncons-104', 'Boucle en deux tronçons disjoints', '',
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.92 45.91),(6.95 45.94,6.9005 45.9004))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.92 45.91),(6.95 45.94,6.9005 45.9004))', 4326), 9000)`); err != nil {
		t.Fatalf("fixture boucle disjointe : %v", err)
	}

	var isLoop bool
	if err := pool.QueryRow(ctx,
		`SELECT is_loop FROM trails WHERE slug = 'boucle-deux-troncons-104'`,
	).Scan(&isLoop); err != nil {
		t.Fatalf("lecture is_loop : %v", err)
	}
	if !isLoop {
		t.Fatalf("is_loop = false pour un MultiLineString à 2 tronçons disjoints dont "+
			"départ/arrivée globaux sont proches (< 500 m), attendu true")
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

func TestGetBySlugResolvesStaleSlugByOSMID(t *testing.T) {
	store, _ := newTestStore(t)
	// Nom changé dans OSM, ancien lien ou faute de frappe : l'identifiant OSM
	// final suffit à retrouver la fiche, qui renvoie son slug canonique.
	d, err := store.GetBySlug(context.Background(), "ancien-nom-101", "")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if d.Slug != "balcon-de-chamonix-101" {
		t.Fatalf("slug = %q, attendu le slug canonique", d.Slug)
	}
	for _, slug := range []string{"ancien-nom-999", "101"} {
		if _, err := store.GetBySlug(context.Background(), slug, ""); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s : err = %v, attendu ErrNotFound", slug, err)
		}
	}
}

func TestGetBySlugExposesStartCommune(t *testing.T) {
	store, _ := newTestStore(t)
	ctx := context.Background()
	d, err := store.GetBySlug(ctx, "balcon-de-chamonix-101", "")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if d.StartCommune != nil || d.StartDepartement != nil {
		t.Fatalf("commune avant backfill : %v / %v", d.StartCommune, d.StartDepartement)
	}
	if err := store.SetStartCommune(ctx, d.ID, "Chamonix-Mont-Blanc", "74"); err != nil {
		t.Fatalf("SetStartCommune : %v", err)
	}
	d, err = store.GetBySlug(ctx, "balcon-de-chamonix-101", "")
	if err != nil {
		t.Fatalf("GetBySlug : %v", err)
	}
	if d.StartCommune == nil || *d.StartCommune != "Chamonix-Mont-Blanc" ||
		d.StartDepartement == nil || *d.StartDepartement != "Haute-Savoie" {
		t.Fatalf("commune = %v, département = %v", d.StartCommune, d.StartDepartement)
	}
}
