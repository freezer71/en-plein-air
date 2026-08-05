package importer

import (
	"context"
	"errors"
	"testing"

	"enpleinair/api/internal/seed"
)

// bonneRelation : ~3,1 km à lat 45 (2 ways raccordables de ~1,57 km).
func bonneRelation(id int64, name string) Relation {
	return Relation{
		ID:   id,
		Tags: map[string]string{"name": name, "ref": "RW10", "description": "Jolie boucle."},
		Ways: [][]seed.Point{
			{{Lat: 45, Lng: 6.00}, {Lat: 45, Lng: 6.02}},
			{{Lat: 45, Lng: 6.02}, {Lat: 45, Lng: 6.04}},
		},
	}
}

type fakeRelations struct {
	byKey map[string][]Relation
	fail  map[string]bool
}

func (f *fakeRelations) Relations(ctx context.Context, key string, b BBox) ([]Relation, error) {
	if f.fail[key] {
		return nil, errors.New("panne overpass")
	}
	return f.byKey[key], nil
}

type fakeElevation struct{ err error }

func (f *fakeElevation) Elevations(ctx context.Context, pts []seed.Point) ([]float64, error) {
	if f.err != nil {
		return nil, f.err
	}
	out := make([]float64, len(pts))
	for i := range out {
		out[i] = 1000
	}
	return out, nil
}

type fakeStore struct {
	upserts     []TrailInput
	purgeKept   []int64
	purgeCalled bool
}

func (f *fakeStore) UpsertTrail(ctx context.Context, in TrailInput) (string, error) {
	f.upserts = append(f.upserts, in)
	return "id-fake", nil
}

func (f *fakeStore) PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error) {
	f.purgeCalled = true
	f.purgeKept = kept
	return 1, nil
}

// Un seul massif d'une tuile pour les tests : 45..45.5 / 6..6.5.
func massifTest() []Massif {
	return []Massif{{Key: "test", Name: "Test", Box: BBox{45.0, 6.0, 45.5, 6.5}}}
}

func TestRunImporteFiltreEtPurge(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {
			bonneRelation(1, "Col du Test"),
			bonneRelation(2, "boucle-du-lac-noir-export"), // nom-slug : rejeté
		},
	}}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.Candidates != 2 || st.Imported != 1 || st.Rejected != 1 {
		t.Fatalf("stats = %+v, attendu 2 candidats / 1 importé / 1 rejeté", st)
	}
	if len(store.upserts) != 1 || store.upserts[0].Name != "Col du Test" {
		t.Fatalf("upserts = %+v", store.upserts)
	}
	// La ref technique RW10 est nettoyée, la description reprise.
	if store.upserts[0].Ref != "" || store.upserts[0].Description != "Jolie boucle." {
		t.Fatalf("métadonnées = ref %q / desc %q", store.upserts[0].Ref, store.upserts[0].Description)
	}
	if !store.purgeCalled || len(store.purgeKept) != 1 || store.purgeKept[0] != 1 {
		t.Fatalf("purge : called=%v kept=%v, attendu kept=[1]", store.purgeCalled, store.purgeKept)
	}
	if st.Purged != 1 {
		t.Fatalf("Purged = %d, attendu 1", st.Purged)
	}
}

func TestRunSautePurgeSiTuileEnEchec(t *testing.T) {
	// Massif de 2 tuiles : la seconde échoue → pas de purge.
	massifs := []Massif{{Key: "test", Name: "Test", Box: BBox{45.0, 6.0, 45.5, 7.0}}}
	rels := &fakeRelations{
		byKey: map[string][]Relation{"45.00_6.00": {bonneRelation(1, "Col du Test")}},
		fail:  map[string]bool{"45.00_6.50": true},
	}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifs, Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.TilesFailed != 1 || store.purgeCalled {
		t.Fatalf("tuile en échec : TilesFailed=%d purgeCalled=%v, attendu 1/false", st.TilesFailed, store.purgeCalled)
	}
}

func TestRunPanneAltimetrieProtegeDeLaPurge(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{err: errors.New("ign en panne")}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	// Sauté pour panne amont : pas importé, mais compté dans kept — le
	// sentier existant en base ne doit pas être purgé pour une panne IGN.
	if st.SkippedErrors != 1 || st.Imported != 0 {
		t.Fatalf("stats = %+v", st)
	}
	if len(store.purgeKept) != 1 || store.purgeKept[0] != 1 {
		t.Fatalf("kept = %v, attendu [1]", store.purgeKept)
	}
}

func TestRunRepriseViaMarqueurs(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	store := &fakeStore{}
	cache := &Cache{Dir: t.TempDir()}
	cfg := Config{Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: store, Cache: cache}

	if _, err := Run(context.Background(), cfg); err != nil {
		t.Fatalf("run 1 : %v", err)
	}
	st2, err := Run(context.Background(), cfg)
	if err != nil {
		t.Fatalf("run 2 : %v", err)
	}
	if st2.UpToDate != 1 || st2.Imported != 0 || len(store.upserts) != 1 {
		t.Fatalf("reprise : stats=%+v upserts=%d, attendu 1 à jour / 1 seul upsert au total", st2, len(store.upserts))
	}
	// Même à jour, la relation reste protégée de la purge.
	if len(store.purgeKept) != 1 || store.purgeKept[0] != 1 {
		t.Fatalf("kept = %v, attendu [1]", store.purgeKept)
	}
}

func TestRunScopeIsoleLesMarqueursDeReprise(t *testing.T) {
	// Même Cache disque, deux Scope différents (ex. run local puis run
	// prod) : le 2e run ne doit pas trouver la relation "à jour" à tort.
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	cache := &Cache{Dir: t.TempDir()}

	storeLocal := &fakeStore{}
	if _, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: storeLocal, Cache: cache, Scope: "local",
	}); err != nil {
		t.Fatalf("run local : %v", err)
	}

	storeProd := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: storeProd, Cache: cache, Scope: "prod",
	})
	if err != nil {
		t.Fatalf("run prod : %v", err)
	}
	if st.Imported != 1 || st.UpToDate != 0 || len(storeProd.upserts) != 1 {
		t.Fatalf("run prod = %+v upserts=%d, attendu 1 importé (pas 'à jour' malgré le cache local)", st, len(storeProd.upserts))
	}
}

// flakyStore échoue les `fails` premiers appels à UpsertTrail puis réussit
// (RetryDelay=0 dans les tests : le backoff est instantané).
type flakyStore struct {
	fails       int
	upserts     []TrailInput
	purgeCalled bool
	purgeKept   []int64
}

func (f *flakyStore) UpsertTrail(ctx context.Context, in TrailInput) (string, error) {
	if f.fails > 0 {
		f.fails--
		return "", errors.New("erreur DB transitoire")
	}
	f.upserts = append(f.upserts, in)
	return "id-fake", nil
}

func (f *flakyStore) PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error) {
	f.purgeCalled = true
	f.purgeKept = kept
	return 1, nil
}

func TestRunReessaieUpsertApresErreursTransitoires(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	store := &flakyStore{fails: 2} // échoue 2 fois, réussit à la 3e tentative
	st, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.Imported != 1 || len(store.upserts) != 1 {
		t.Fatalf("stats = %+v upserts=%d, attendu 1 import réussi après 2 échecs transitoires", st, len(store.upserts))
	}
}

func TestRunEchoueApresEpuisementDesTentativesUpsert(t *testing.T) {
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
	}}
	store := &flakyStore{fails: 3} // échoue à chaque tentative (3/3)
	_, err := Run(context.Background(), Config{
		Massifs: massifTest(), Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err == nil {
		t.Fatal("échec persistant sur les 3 tentatives : erreur attendue")
	}
}

func TestRunDedoublonneEntreTuiles(t *testing.T) {
	// La même relation servie par deux tuiles : un seul import.
	massifs := []Massif{{Key: "test", Name: "Test", Box: BBox{45.0, 6.0, 45.5, 7.0}}}
	rels := &fakeRelations{byKey: map[string][]Relation{
		"45.00_6.00": {bonneRelation(1, "Col du Test")},
		"45.00_6.50": {bonneRelation(1, "Col du Test")},
	}}
	store := &fakeStore{}
	st, err := Run(context.Background(), Config{
		Massifs: massifs, Relations: rels,
		Elevation: &fakeElevation{}, Store: store,
	})
	if err != nil {
		t.Fatalf("Run : %v", err)
	}
	if st.Candidates != 1 || len(store.upserts) != 1 {
		t.Fatalf("dédoublonnage : candidats=%d upserts=%d, attendu 1/1", st.Candidates, len(store.upserts))
	}
}
