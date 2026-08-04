package trails

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

// newMineTestRouter monte les routes /me/trails avec des fetchers factices
// (aucun appel réseau : Overpass échoue silencieusement, POI vides ; le GPX de
// test porte ses altitudes donc Open-Meteo n'est pas sollicité) et renvoie les
// jetons de deux utilisateurs distincts, plus le canal signalant la fin de
// chaque enrichissement en tâche de fond (voir awaitEnrichment).
func newMineTestRouter(t *testing.T) (http.Handler, string, string, <-chan string) {
	t.Helper()
	store, pool := newTestStore(t)

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	mine := NewMineHandler(store, nil, failingWaterways{})
	mine.pois = &fakePoiFetcher{} // POI vides, pas d'appel Overpass réel
	enriched := make(chan string, 8)
	mine.enrichDone = func(slug string) { enriched <- slug }

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		mine.Mount(r, authHandler.RequireAuth)
	})

	alice, err := authSvc.RegisterVerified(t.Context(), "alice@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}
	bob, err := authSvc.RegisterVerified(t.Context(), "bob@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register bob : %v", err)
	}
	return r, alice.AccessToken, bob.AccessToken, enriched
}

// awaitEnrichment attend la fin de l'enrichissement en tâche de fond d'un
// import — indispensable avant toute assertion sur les POI/spots, et avant la
// fin du test (sinon la goroutine peut toucher un pool déjà fermé).
func awaitEnrichment(t *testing.T, ch <-chan string) {
	t.Helper()
	select {
	case <-ch:
	case <-time.After(10 * time.Second):
		t.Fatal("enrichissement en tâche de fond jamais terminé")
	}
}

func importBody(t *testing.T, name string) string {
	t.Helper()
	payload, err := json.Marshal(map[string]any{"name": name, "gpx": gpxFixture})
	if err != nil {
		t.Fatal(err)
	}
	return string(payload)
}

func TestImportMyTrailAndIsolation(t *testing.T) {
	h, alice, bob, enriched := newMineTestRouter(t)

	// Anonyme → 401.
	rec, _ := adminJSON(t, h, http.MethodPost, "/v1/me/trails", importBody(t, "Ma trace"), "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonyme : code = %d, attendu 401", rec.Code)
	}

	// Alice importe → 201 immédiat, enrichissement lancé en tâche de fond.
	rec, body := adminJSON(t, h, http.MethodPost, "/v1/me/trails", importBody(t, "Ma trace"), alice)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	id, _ := body["id"].(string)
	if id == "" || body["name"] != "Ma trace" {
		t.Fatalf("détail import inattendu : %v", body)
	}
	if length, _ := body["lengthM"].(float64); length < 1250 || length > 1450 {
		t.Fatalf("lengthM = %v, attendu ~1340", body["lengthM"])
	}
	if _, ok := body["bivouacSpots"].([]any); !ok {
		t.Fatalf("bivouacSpots absent : %v", body["bivouacSpots"])
	}
	if _, ok := body["pois"].([]any); !ok {
		t.Fatalf("pois absent : %v", body["pois"])
	}
	if body["enrichmentStatus"] != "pending" {
		t.Fatalf("enrichmentStatus = %v, attendu pending", body["enrichmentStatus"])
	}
	awaitEnrichment(t, enriched)

	// Alice liste : sa trace y est.
	rec, list := adminJSON(t, h, http.MethodGet, "/v1/me/trails", "", alice)
	if rec.Code != http.StatusOK {
		t.Fatalf("liste alice : code = %d", rec.Code)
	}
	if trails, _ := list["trails"].([]any); len(trails) != 1 {
		t.Fatalf("liste alice : %v", list["trails"])
	}

	// Bob ne voit rien, ne peut ni lire ni supprimer la trace d'Alice (404).
	_, listBob := adminJSON(t, h, http.MethodGet, "/v1/me/trails", "", bob)
	if trails, _ := listBob["trails"].([]any); len(trails) != 0 {
		t.Fatalf("liste bob : %v", listBob["trails"])
	}
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/me/trails/"+id, "", bob)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("get bob : code = %d, attendu 404", rec.Code)
	}
	rec, _ = adminJSON(t, h, http.MethodDelete, "/v1/me/trails/"+id, "", bob)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("delete bob : code = %d, attendu 404", rec.Code)
	}

	// Export GPX par Alice → fichier GPX.
	req := httptest.NewRequest(http.MethodGet, "/v1/me/trails/"+id+"/gpx", nil)
	req.Header.Set("Authorization", "Bearer "+alice)
	gpxRec := httptest.NewRecorder()
	h.ServeHTTP(gpxRec, req)
	if gpxRec.Code != http.StatusOK {
		t.Fatalf("export gpx : code = %d", gpxRec.Code)
	}
	if ct := gpxRec.Header().Get("Content-Type"); ct != "application/gpx+xml" {
		t.Fatalf("content-type = %q", ct)
	}
	if !strings.Contains(gpxRec.Body.String(), "<trkpt") {
		t.Fatalf("le GPX exporté ne contient pas de points")
	}

	// Alice supprime → 204, puis la trace disparaît (404).
	rec, _ = adminJSON(t, h, http.MethodDelete, "/v1/me/trails/"+id, "", alice)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("delete alice : code = %d, attendu 204", rec.Code)
	}
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/me/trails/"+id, "", alice)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("get après suppression : code = %d, attendu 404", rec.Code)
	}
}

// Recompute rejoue l'enrichissement : une trace importée sans POI (Overpass
// muet à l'import) récupère ses points d'eau au recalcul.
func TestRecomputeMyTrail(t *testing.T) {
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	mine := NewMineHandler(store, nil, failingWaterways{})
	mine.pois = &fakePoiFetcher{} // aucun POI à l'import
	enriched := make(chan string, 1)
	mine.enrichDone = func(slug string) { enriched <- slug }

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { mine.Mount(r, authHandler.RequireAuth) })

	alice, err := authSvc.RegisterVerified(t.Context(), "alice@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}
	bob, err := authSvc.RegisterVerified(t.Context(), "bob@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register bob : %v", err)
	}

	rec, body := adminJSON(t, r, http.MethodPost, "/v1/me/trails", importBody(t, "Trace"), alice.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	id, _ := body["id"].(string)
	if pois, _ := body["pois"].([]any); len(pois) != 0 {
		t.Fatalf("import : pois = %v, attendu 0", body["pois"])
	}
	awaitEnrichment(t, enriched)

	// La BD TOPO « revient » : un point d'eau sur le tracé (2e point du GPX).
	mine.pois = &fakePoiFetcher{items: []RawPoi{
		{Kind: "water", Lat: 45.9220, Lng: 6.8750, Name: "Fontaine", Nature: "fountain"},
	}}

	// Un autre utilisateur ne peut pas recalculer la trace d'Alice.
	rec, _ = adminJSON(t, r, http.MethodPost, "/v1/me/trails/"+id+"/recompute", "", bob.AccessToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("recompute bob : code = %d, attendu 404", rec.Code)
	}

	rec, recomputed := adminJSON(t, r, http.MethodPost, "/v1/me/trails/"+id+"/recompute", "", alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("recompute alice : code = %d : %v", rec.Code, recomputed)
	}
	pois, _ := recomputed["pois"].([]any)
	if len(pois) < 1 {
		t.Fatalf("recompute : pois = %v, attendu au moins 1 point d'eau", recomputed["pois"])
	}
	if recomputed["enrichmentStatus"] != "done" {
		t.Fatalf("enrichmentStatus après recompute = %v, attendu done", recomputed["enrichmentStatus"])
	}
}

// L'import répond 201 immédiatement (enrichmentStatus "pending", listes
// vides) puis l'enrichissement en tâche de fond trouve et stocke les POI eau :
// la fiche les voit apparaître au polling, statut "done".
func TestImportComputesPois(t *testing.T) {
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	mine := NewMineHandler(store, nil, failingWaterways{})
	mine.pois = &fakePoiFetcher{items: []RawPoi{
		{Kind: "water", Lat: 45.9220, Lng: 6.8750, Name: "Fontaine", Nature: "fountain"},
	}}
	enriched := make(chan string, 1)
	mine.enrichDone = func(slug string) { enriched <- slug }

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { mine.Mount(r, authHandler.RequireAuth) })

	alice, err := authSvc.RegisterVerified(t.Context(), "alice@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}

	rec, body := adminJSON(t, r, http.MethodPost, "/v1/me/trails", importBody(t, "Trace"), alice.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	if body["enrichmentStatus"] != "pending" {
		t.Fatalf("enrichmentStatus à l'import = %v, attendu pending", body["enrichmentStatus"])
	}
	if pois, _ := body["pois"].([]any); len(pois) != 0 {
		t.Fatalf("import : pois = %v, attendu 0 (calcul en fond)", body["pois"])
	}
	id, _ := body["id"].(string)

	awaitEnrichment(t, enriched)

	rec, detail := adminJSON(t, r, http.MethodGet, "/v1/me/trails/"+id, "", alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("get : code = %d", rec.Code)
	}
	if detail["enrichmentStatus"] != "done" {
		t.Fatalf("enrichmentStatus après enrichissement = %v, attendu done", detail["enrichmentStatus"])
	}
	pois, _ := detail["pois"].([]any)
	if len(pois) != 1 {
		t.Fatalf("pois = %v, attendu la fontaine", detail["pois"])
	}
	poi, _ := pois[0].(map[string]any)
	if poi["kind"] != "water" || poi["name"] != "Fontaine" {
		t.Fatalf("poi inattendu : %v", poi)
	}
	// Round-trip ReplacePois → ListPois : la nature BD TOPO survit au
	// stockage, et potable (abandonné) n'apparaît plus jamais dans le JSON.
	if poi["nature"] != "fountain" {
		t.Fatalf("nature = %v, attendu fountain", poi["nature"])
	}
	if _, ok := poi["potable"]; ok {
		t.Fatalf("potable ne doit plus apparaître dans le JSON du POI : %v", poi)
	}
	// bivouacSpots présent (vide ici : le tracé de test, rééchantillonné à
	// 100 m, est raide de bout en bout — la pente réelle interpolée dépasse le
	// seuil, contrairement à l'ancien calcul sur points bruts clairsemés où la
	// pente locale ressortait à 0).
	if _, ok := detail["bivouacSpots"].([]any); !ok {
		t.Fatalf("bivouacSpots absent : %v", detail["bivouacSpots"])
	}
}

// Un recalcul dont le fetch POI échoue (WFS Géoplateforme indisponible)
// conserve les POI déjà stockés au lieu de les effacer — même garde que
// cmd/backfill-spots.
func TestRecomputePreservesPoisOnFetchFailure(t *testing.T) {
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	mine := NewMineHandler(store, nil, failingWaterways{})
	mine.pois = &fakePoiFetcher{items: []RawPoi{
		{Kind: "water", Lat: 45.9220, Lng: 6.8750, Name: "Fontaine", Nature: "fountain"},
	}}
	enriched := make(chan string, 1)
	mine.enrichDone = func(slug string) { enriched <- slug }

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) { mine.Mount(r, authHandler.RequireAuth) })

	alice, err := authSvc.RegisterVerified(t.Context(), "alice@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}

	rec, body := adminJSON(t, r, http.MethodPost, "/v1/me/trails", importBody(t, "Trace"), alice.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	id, _ := body["id"].(string)
	awaitEnrichment(t, enriched)
	rec, imported := adminJSON(t, r, http.MethodGet, "/v1/me/trails/"+id, "", alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("get après import : code = %d", rec.Code)
	}
	if pois, _ := imported["pois"].([]any); len(pois) != 1 {
		t.Fatalf("import : pois = %v, attendu la fontaine", imported["pois"])
	}

	// Overpass tombe : le recalcul ne doit pas effacer la fontaine.
	mine.pois = failingPoiFetcher{}
	rec, recomputed := adminJSON(t, r, http.MethodPost, "/v1/me/trails/"+id+"/recompute", "", alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("recompute : code = %d : %v", rec.Code, recomputed)
	}
	if pois, _ := recomputed["pois"].([]any); len(pois) != 1 {
		t.Fatalf("recompute : pois = %v, attendu la fontaine conservée", recomputed["pois"])
	}
	if recomputed["enrichmentStatus"] != "failed" {
		t.Fatalf("enrichmentStatus après recompute en échec = %v, attendu failed", recomputed["enrichmentStatus"])
	}
	// Et en base aussi (pas seulement dans la réponse).
	rec, detail := adminJSON(t, r, http.MethodGet, "/v1/me/trails/"+id, "", alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("get : code = %d", rec.Code)
	}
	if pois, _ := detail["pois"].([]any); len(pois) != 1 {
		t.Fatalf("get : pois = %v, attendu la fontaine en base", detail["pois"])
	}
}

// Sans nom fourni, la trace hérite du <trk><name> du GPX.
func TestImportMyTrailNameFallback(t *testing.T) {
	h, alice, _, enriched := newMineTestRouter(t)
	rec, body := adminJSON(t, h, http.MethodPost, "/v1/me/trails", importBody(t, "  "), alice)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	if body["name"] != "Montée test" {
		t.Fatalf("nom = %v, attendu le nom du GPX « Montée test »", body["name"])
	}
	awaitEnrichment(t, enriched)
}
