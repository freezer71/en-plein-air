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

func newTestRouter(t *testing.T) (http.Handler, *auth.Service) {
	t.Helper()
	store, pool := newTestStore(t)

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
	})
	return r, authSvc
}

func get(t *testing.T, h http.Handler, path, bearer string) (*httptest.ResponseRecorder, []byte) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec, rec.Body.Bytes()
}

func TestListTrailsEndpoint(t *testing.T) {
	h, _ := newTestRouter(t)
	rec, body := get(t, h, "/v1/trails?near=45.92,6.87", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails []Summary `json:"trails"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 2 || out.Trails[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("liste inattendue : %+v", out.Trails)
	}
}

func TestListTrailsPagination(t *testing.T) {
	h, _ := newTestRouter(t)

	type page struct {
		Trails     []Summary `json:"trails"`
		NextOffset *int      `json:"nextOffset"`
	}
	fetch := func(path string) page {
		t.Helper()
		rec, body := get(t, h, path, "")
		if rec.Code != http.StatusOK {
			t.Fatalf("%s : code = %d : %s", path, rec.Code, body)
		}
		var out page
		if err := json.Unmarshal(body, &out); err != nil {
			t.Fatalf("%s : JSON : %v", path, err)
		}
		return out
	}

	first := fetch("/v1/trails?limit=1")
	if len(first.Trails) != 1 || first.Trails[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("page 1 : %+v", first.Trails)
	}
	if first.NextOffset == nil || *first.NextOffset != 1 {
		t.Fatalf("nextOffset page 1 = %v, attendu 1", first.NextOffset)
	}

	second := fetch("/v1/trails?limit=1&offset=1")
	if len(second.Trails) != 1 || second.Trails[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("page 2 : %+v", second.Trails)
	}
	if second.NextOffset == nil || *second.NextOffset != 2 {
		t.Fatalf("nextOffset page 2 = %v, attendu 2", second.NextOffset)
	}

	// Dernière page pleine → page suivante vide, nextOffset null : le client s'arrête.
	last := fetch("/v1/trails?limit=1&offset=2")
	if len(last.Trails) != 0 || last.NextOffset != nil {
		t.Fatalf("page 3 : %+v, nextOffset %v (attendu vide/null)", last.Trails, last.NextOffset)
	}
}

func TestListTrailsRadiusFiltersAndClamps(t *testing.T) {
	h, _ := newTestRouter(t)

	rec, body := get(t, h, "/v1/trails?near=45.92,6.87&radius=5000", "")
	var out struct {
		Trails []Summary `json:"trails"`
	}
	if err := json.Unmarshal(body, &out); rec.Code != http.StatusOK || err != nil {
		t.Fatalf("radius 5000 : code %d, err %v", rec.Code, err)
	}
	if len(out.Trails) != 1 || out.Trails[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("radius 5000 : %+v", out.Trails)
	}

	// radius=50 clampé au plancher (1 km) : le Balcon (< 500 m) reste retourné.
	rec, body = get(t, h, "/v1/trails?near=45.92,6.87&radius=50", "")
	out.Trails = nil
	if err := json.Unmarshal(body, &out); rec.Code != http.StatusOK || err != nil {
		t.Fatalf("radius 50 : code %d, err %v", rec.Code, err)
	}
	if len(out.Trails) != 1 || out.Trails[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("radius clampé : %+v", out.Trails)
	}
}

func TestListTrailsRejectsBadPaginationParams(t *testing.T) {
	h, _ := newTestRouter(t)
	for _, path := range []string{
		"/v1/trails?offset=-1",
		"/v1/trails?offset=abc",
		"/v1/trails?radius=abc",
		"/v1/trails?near=45.92,6.87&radius=0",
	} {
		rec, _ := get(t, h, path, "")
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s : code = %d, attendu 400", path, rec.Code)
		}
	}
}

func TestListTrailsRejectsBadNear(t *testing.T) {
	h, _ := newTestRouter(t)
	rec, _ := get(t, h, "/v1/trails?near=pas-des-coordonnees", "")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("code = %d, attendu 400", rec.Code)
	}
}

func TestGetTrailEndpoint(t *testing.T) {
	h, _ := newTestRouter(t)
	rec, body := get(t, h, "/v1/trails/balcon-de-chamonix-101", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var detail Detail
	if err := json.Unmarshal(body, &detail); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if detail.Name != "Balcon de Chamonix" || len(detail.GeometryGeoJSON) == 0 {
		t.Fatalf("détail inattendu : %+v", detail)
	}

	rec, _ = get(t, h, "/v1/trails/inconnu", "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("slug inconnu : code = %d, attendu 404", rec.Code)
	}
}

func TestExportGPXEndpoint(t *testing.T) {
	h, _ := newTestRouter(t)
	rec, body := get(t, h, "/v1/trails/balcon-de-chamonix-101/gpx", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "application/gpx+xml" {
		t.Fatalf("Content-Type = %q", ct)
	}
	if cd := rec.Header().Get("Content-Disposition"); !strings.Contains(cd, `attachment`) ||
		!strings.Contains(cd, "balcon-de-chamonix-101.gpx") {
		t.Fatalf("Content-Disposition = %q", cd)
	}
	points, _, err := ParseGPX(body)
	if err != nil || len(points) != 3 {
		t.Fatalf("GPX produit invalide : %d points, err %v", len(points), err)
	}

	rec, _ = get(t, h, "/v1/trails/inconnu/gpx", "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("slug inconnu : code = %d, attendu 404", rec.Code)
	}
}

func TestListTrailsBBox(t *testing.T) {
	h, _ := newTestRouter(t)

	// Mode carte : tri par longueur décroissante, nextOffset toujours null.
	rec, body := get(t, h, "/v1/trails?bbox=6.5,45.8,7.0,46.2", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails     []Summary `json:"trails"`
		NextOffset *int      `json:"nextOffset"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 2 || out.Trails[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("attendu Tour des Fiz d'abord (plus long), reçu %+v", out.Trails)
	}
	if out.NextOffset != nil {
		t.Fatalf("nextOffset = %v, attendu null en mode bbox", *out.NextOffset)
	}
}

func TestListTrailsBBoxInvalide(t *testing.T) {
	h, _ := newTestRouter(t)
	for _, path := range []string{
		"/v1/trails?bbox=6.5,45.8,7.0",             // 3 valeurs
		"/v1/trails?bbox=abc,45.8,7.0,46.2",        // non numérique
		"/v1/trails?bbox=7.0,45.8,6.5,46.2",        // ouest >= est
		"/v1/trails?bbox=6.5,46.2,7.0,45.8",        // sud >= nord
		"/v1/trails?bbox=-190,45.8,7.0,46.2",       // hors bornes WGS84
		"/v1/trails?bbox=6.5,45.8,7.0,46.2&near=45.9,6.8", // exclusif avec near
	} {
		rec, body := get(t, h, path, "")
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s : code = %d, attendu 400 : %s", path, rec.Code, body)
		}
		var e struct {
			Code string `json:"code"`
		}
		if err := json.Unmarshal(body, &e); err != nil || e.Code != "invalid_bbox" {
			t.Fatalf("%s : code erreur = %q, attendu invalid_bbox", path, e.Code)
		}
	}
}

func TestListTrailsRejectsBadDimensionParams(t *testing.T) {
	h, _ := newTestRouter(t)
	cases := []struct {
		path    string
		errCode string
	}{
		{"/v1/trails?lmin=abc", "invalid_length"},
		{"/v1/trails?lmin=5000&lmax=1000", "invalid_length"},
		{"/v1/trails?dmin=-1", "invalid_duration"},
		{"/v1/trails?amax=xyz", "invalid_ascent"},
		{"/v1/trails?loop=peut-etre", "invalid_loop"},
	}
	for _, tc := range cases {
		rec, body := get(t, h, tc.path, "")
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s : code = %d, attendu 400 : %s", tc.path, rec.Code, body)
		}
		var e struct {
			Code string `json:"code"`
		}
		if err := json.Unmarshal(body, &e); err != nil || e.Code != tc.errCode {
			t.Fatalf("%s : code erreur = %q, attendu %q", tc.path, e.Code, tc.errCode)
		}
	}
}

func TestListTrailsFiltersByLength(t *testing.T) {
	h, _ := newTestRouter(t)
	// Le Balcon (2500 m) passe, le Tour des Fiz (14000 m) est exclu.
	rec, body := get(t, h, "/v1/trails?near=45.92,6.87&lmax=5000", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails []Summary `json:"trails"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 1 || out.Trails[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("lmax=5000 : %+v", out.Trails)
	}
}

func TestListTrailsFiltersByLoopInBBox(t *testing.T) {
	h, _, pool := newTestRouterWithPool(t)

	ctx := t.Context()
	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m)
		VALUES ('boucle-du-lac-103', 'Boucle du lac', '',
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.90 45.90,6.93 45.93,6.90 45.9004))', 4326), 7000)`); err != nil {
		t.Fatalf("fixture boucle : %v", err)
	}

	rec, body := get(t, h, "/v1/trails?bbox=6.5,45.8,7.0,46.2&loop=true", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails []Summary `json:"trails"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 1 || out.Trails[0].Slug != "boucle-du-lac-103" {
		t.Fatalf("bbox loop=true : %+v", out.Trails)
	}
}

func TestListTrailsCombinesEffortAndLength(t *testing.T) {
	h, _ := newTestRouter(t)
	// effort=1 (Balcon) ∩ lmax=5000 (Balcon aussi) : le Balcon seul.
	rec, body := get(t, h, "/v1/trails?effort=1&lmax=5000", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails []Summary `json:"trails"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 1 || out.Trails[0].Slug != "balcon-de-chamonix-101" {
		t.Fatalf("effort=1&lmax=5000 : %+v", out.Trails)
	}
}

func TestSavedTrailsEndpointsRequireAuthAndWork(t *testing.T) {
	h, authSvc := newTestRouter(t)

	// Sans token → 401.
	rec, _ := get(t, h, "/v1/me/saved-trails", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans token : code = %d, attendu 401", rec.Code)
	}

	// Avec un compte : sauvegarder, lister, retirer.
	pair, err := authSvc.RegisterVerified(t.Context(), "marie@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register : %v", err)
	}

	_, body := get(t, h, "/v1/trails/balcon-de-chamonix-101", "")
	var detail Detail
	_ = json.Unmarshal(body, &detail)

	req := httptest.NewRequest(http.MethodPut, "/v1/me/saved-trails/"+detail.ID, nil)
	req.Header.Set("Authorization", "Bearer "+pair.AccessToken)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("PUT : code = %d, attendu 204 (%s)", rec.Code, rec.Body.String())
	}

	rec, body = get(t, h, "/v1/me/saved-trails", pair.AccessToken)
	var saved struct {
		Trails []Summary `json:"trails"`
	}
	if err := json.Unmarshal(body, &saved); err != nil || len(saved.Trails) != 1 {
		t.Fatalf("GET saved : code %d, %s (err %v)", rec.Code, body, err)
	}
	if saved.Trails[0].SavedAt == nil {
		t.Fatal("savedAt doit être renseigné")
	}

	req = httptest.NewRequest(http.MethodDelete, "/v1/me/saved-trails/"+detail.ID, nil)
	req.Header.Set("Authorization", "Bearer "+pair.AccessToken)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE : code = %d, attendu 204", rec.Code)
	}
}
