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
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store).Mount(r, authHandler.RequireAuth)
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

func TestSavedTrailsEndpointsRequireAuthAndWork(t *testing.T) {
	h, authSvc := newTestRouter(t)

	// Sans token → 401.
	rec, _ := get(t, h, "/v1/me/saved-trails", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans token : code = %d, attendu 401", rec.Code)
	}

	// Avec un compte : sauvegarder, lister, retirer.
	pair, err := authSvc.Register(t.Context(), "marie@example.org", "un mot de passe solide", "")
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
