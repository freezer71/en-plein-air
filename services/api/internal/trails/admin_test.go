package trails

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/seed"
)

// Trace GPX : montée régulière de ~1,6 km à l'est de Chamonix, altitudes incluses.
const gpxFixture = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test">
  <trk><name>Montée test</name><trkseg>
    <trkpt lat="45.9200" lon="6.8700"><ele>1000</ele></trkpt>
    <trkpt lat="45.9220" lon="6.8750"><ele>1080</ele></trkpt>
    <trkpt lat="45.9240" lon="6.8800"><ele>1150</ele></trkpt>
    <trkpt lat="45.9260" lon="6.8850"><ele>1230</ele></trkpt>
  </trkseg></trk>
</gpx>`

func TestParseGPX(t *testing.T) {
	points, elevations, err := ParseGPX([]byte(gpxFixture))
	if err != nil {
		t.Fatalf("ParseGPX : %v", err)
	}
	if len(points) != 4 || len(elevations) != 4 {
		t.Fatalf("points/élévations = %d/%d, attendu 4/4", len(points), len(elevations))
	}
	if points[0].Lat != 45.92 || points[0].Lng != 6.87 || elevations[3] != 1230 {
		t.Fatalf("valeurs inattendues : %+v / %v", points[0], elevations[3])
	}
}

func TestParseGPXRejectsGarbage(t *testing.T) {
	if _, _, err := ParseGPX([]byte("pas du xml")); err == nil {
		t.Fatal("un GPX invalide doit être rejeté")
	}
	if _, _, err := ParseGPX([]byte(`<gpx><trk><trkseg></trkseg></trk></gpx>`)); err == nil {
		t.Fatal("un GPX sans points doit être rejeté")
	}
}

func newAdminTestRouter(t *testing.T) (http.Handler, string, string, *pgxpool.Pool) {
	t.Helper()
	store, pool := newTestStore(t)

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
		NewAdminHandler(store, nil, failingWaterways{}).Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	adminPair, err := authSvc.RegisterVerified(ctx, "admin@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register admin : %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE users SET role='admin' WHERE email='admin@example.org'`); err != nil {
		t.Fatalf("promotion : %v", err)
	}
	userPair, err := authSvc.RegisterVerified(ctx, "user@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register user : %v", err)
	}
	return r, adminPair.AccessToken, userPair.AccessToken, pool
}

func adminJSON(t *testing.T, h http.Handler, method, path, body, bearer string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var decoded map[string]any
	if rec.Body.Len() > 0 {
		_ = json.Unmarshal(rec.Body.Bytes(), &decoded)
	}
	return rec, decoded
}

func createBody(t *testing.T) string {
	t.Helper()
	payload, err := json.Marshal(map[string]any{
		"name":        "Montée test",
		"ref":         "T1",
		"description": "Sentier créé par un administrateur.",
		"gpx":         gpxFixture,
	})
	if err != nil {
		t.Fatal(err)
	}
	return string(payload)
}

func TestAdminCreateTrailFromGPX(t *testing.T) {
	h, adminToken, userToken, _ := newAdminTestRouter(t)

	// Utilisateur standard → 403 ; anonyme → 401.
	rec, _ := adminJSON(t, h, http.MethodPost, "/v1/admin/trails", createBody(t), userToken)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("standard : code = %d, attendu 403", rec.Code)
	}
	rec, _ = adminJSON(t, h, http.MethodPost, "/v1/admin/trails", createBody(t), "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonyme : code = %d, attendu 401", rec.Code)
	}

	// Admin → 201, sentier enrichi automatiquement.
	rec, body := adminJSON(t, h, http.MethodPost, "/v1/admin/trails", createBody(t), adminToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("admin : code = %d : %v", rec.Code, body)
	}
	slug, _ := body["slug"].(string)
	if slug == "" {
		t.Fatalf("slug absent : %v", body)
	}

	// La fiche publique existe et porte les valeurs calculées depuis le GPX :
	// ~1,34 km (3 segments de ~446 m), +230 m (altitudes du fichier).
	rec, detail := adminJSON(t, h, http.MethodGet, "/v1/trails/"+slug, "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("fiche : code = %d", rec.Code)
	}
	length, _ := detail["lengthM"].(float64)
	if length < 1250 || length > 1450 {
		t.Fatalf("lengthM = %v, attendu ~1340", detail["lengthM"])
	}
	ascent, _ := detail["ascentM"].(float64)
	if ascent < 200 || ascent > 260 {
		t.Fatalf("ascentM = %v, attendu ~230", detail["ascentM"])
	}
	if detail["description"] != "Sentier créé par un administrateur." {
		t.Fatalf("description = %v", detail["description"])
	}
	if detail["durationEstMin"] == nil || detail["effortLevel"] == nil {
		t.Fatalf("durée/effort manquants : %v", detail)
	}
}

func TestAdminUpdateAndDeleteTrail(t *testing.T) {
	h, adminToken, _, _ := newAdminTestRouter(t)

	_, created := adminJSON(t, h, http.MethodPost, "/v1/admin/trails", createBody(t), adminToken)
	id, _ := created["id"].(string)
	slug, _ := created["slug"].(string)

	// Mise à jour partielle.
	rec, _ := adminJSON(t, h, http.MethodPatch, "/v1/admin/trails/"+id,
		`{"description":"Nouvelle description.","technicityLevel":3}`, adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("PATCH : code = %d", rec.Code)
	}
	_, detail := adminJSON(t, h, http.MethodGet, "/v1/trails/"+slug, "", "")
	if detail["description"] != "Nouvelle description." {
		t.Fatalf("description non mise à jour : %v", detail["description"])
	}
	if lvl, _ := detail["technicityLevel"].(float64); lvl != 3 {
		t.Fatalf("technicityLevel = %v, attendu 3", detail["technicityLevel"])
	}

	// Suppression → la fiche disparaît.
	rec, _ = adminJSON(t, h, http.MethodDelete, "/v1/admin/trails/"+id, "", adminToken)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE : code = %d", rec.Code)
	}
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/trails/"+slug, "", "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("après suppression : code = %d, attendu 404", rec.Code)
	}
}

func TestAdminRejectsMalformedUUID(t *testing.T) {
	h, adminToken, _, _ := newAdminTestRouter(t)

	// Un id non-UUID doit répondre 404 (introuvable), jamais 500.
	for _, tc := range []struct {
		method, body string
	}{
		{http.MethodPatch, `{"description":"x"}`},
		{http.MethodDelete, ""},
	} {
		rec, _ := adminJSON(t, h, tc.method, "/v1/admin/trails/pas-un-uuid", tc.body, adminToken)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s id malformé : code = %d, attendu 404", tc.method, rec.Code)
		}
	}
}

func TestAdminRejectsOutOfRangeLevels(t *testing.T) {
	h, adminToken, _, _ := newAdminTestRouter(t)

	// À la création : niveaux hors bornes → 400 (sinon violation du CHECK → 500).
	for _, tc := range []struct {
		name, field string
		value       int
		wantCode    string
	}{
		{"technicité trop haute", "technicityLevel", 6, "invalid_technicity"},
		{"technicité nulle", "technicityLevel", 0, "invalid_technicity"},
		{"risque trop haut", "riskLevel", 6, "invalid_risk"},
	} {
		payload, err := json.Marshal(map[string]any{
			"name": "Niveau limite", "gpx": gpxFixture, tc.field: tc.value,
		})
		if err != nil {
			t.Fatal(err)
		}
		rec, body := adminJSON(t, h, http.MethodPost, "/v1/admin/trails", string(payload), adminToken)
		if rec.Code != http.StatusBadRequest || body["code"] != tc.wantCode {
			t.Fatalf("%s : code = %d / %v, attendu 400 / %s", tc.name, rec.Code, body["code"], tc.wantCode)
		}
	}

	// Au PATCH : même garde sur un sentier existant.
	_, created := adminJSON(t, h, http.MethodPost, "/v1/admin/trails", createBody(t), adminToken)
	id, _ := created["id"].(string)
	rec, body := adminJSON(t, h, http.MethodPatch, "/v1/admin/trails/"+id, `{"riskLevel":9}`, adminToken)
	if rec.Code != http.StatusBadRequest || body["code"] != "invalid_risk" {
		t.Fatalf("PATCH niveau hors bornes : code = %d / %v, attendu 400 / invalid_risk", rec.Code, body["code"])
	}
}

// Le fetcher d'altitude n'est sollicité que si le GPX n'a pas d'<ele>.
type stubElevations struct{ called bool }

func (s *stubElevations) Elevations(_ context.Context, pts []seed.Point) ([]float64, error) {
	s.called = true
	out := make([]float64, len(pts))
	for i := range out {
		out[i] = 1000 + float64(i)*50
	}
	return out, nil
}

func TestAdminCreateFetchesElevationsWhenMissing(t *testing.T) {
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	stub := &stubElevations{}
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewAdminHandler(store, stub, failingWaterways{}).Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	pair, _ := authSvc.RegisterVerified(ctx, "admin2@example.org", "un mot de passe solide", "")
	_, _ = pool.Exec(ctx, `UPDATE users SET role='admin' WHERE email='admin2@example.org'`)

	gpxSansEle := strings.ReplaceAll(gpxFixture, "<ele>1000</ele>", "")
	gpxSansEle = strings.ReplaceAll(gpxSansEle, "<ele>1080</ele>", "")
	gpxSansEle = strings.ReplaceAll(gpxSansEle, "<ele>1150</ele>", "")
	gpxSansEle = strings.ReplaceAll(gpxSansEle, "<ele>1230</ele>", "")
	payload, _ := json.Marshal(map[string]any{"name": "Sans altitude", "gpx": gpxSansEle})

	rec, body := adminJSON(t, h(r), http.MethodPost, "/v1/admin/trails", string(payload), pair.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("code = %d : %v", rec.Code, body)
	}
	if !stub.called {
		t.Fatal("le fetcher d'altitude aurait dû être appelé (GPX sans <ele>)")
	}
}

func h(r http.Handler) http.Handler { return r }
