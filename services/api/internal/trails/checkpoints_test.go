package trails

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/auth"
)

// newTestRouterWithPool : comme newTestRouter, en exposant aussi le pool
// pour insérer des fixtures supplémentaires (spots bivouac).
func newTestRouterWithPool(t *testing.T) (http.Handler, *auth.Service, *pgxpool.Pool) {
	t.Helper()
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
	})
	return r, authSvc, pool
}

func doJSON(t *testing.T, h http.Handler, method, path, bearer, body string) (*httptest.ResponseRecorder, []byte) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec, rec.Body.Bytes()
}

func TestCheckpointsRequireAuth(t *testing.T) {
	h, _ := newTestRouter(t)

	rec, _ := get(t, h, "/v1/trails/balcon-de-chamonix-101/checkpoints", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("GET sans token : code = %d, attendu 401", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/trails/balcon-de-chamonix-101/checkpoints", "",
		`{"kind":"bivouac","lat":45.921,"lng":6.872}`)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("POST sans token : code = %d, attendu 401", rec.Code)
	}
}

func TestCheckpointsLifecycle(t *testing.T) {
	h, authSvc := newTestRouter(t)
	me, err := authSvc.RegisterVerified(t.Context(), "marie@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register : %v", err)
	}

	// Création.
	rec, body := doJSON(t, h, http.MethodPost, "/v1/trails/balcon-de-chamonix-101/checkpoints",
		me.AccessToken, `{"kind":"bivouac","name":"Sous le mélèze","lat":45.921,"lng":6.872}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST : code = %d (%s)", rec.Code, body)
	}
	var created Checkpoint
	if err := json.Unmarshal(body, &created); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if created.ID == "" || created.Kind != "bivouac" || created.Name != "Sous le mélèze" {
		t.Fatalf("checkpoint créé inattendu : %+v", created)
	}
	if created.Lat < 45.9209 || created.Lat > 45.9211 || created.Lng < 6.8719 || created.Lng > 6.8721 {
		t.Fatalf("coordonnées inattendues : %+v", created)
	}

	// Kind inconnu, coordonnées invalides, sentier inconnu.
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/trails/balcon-de-chamonix-101/checkpoints",
		me.AccessToken, `{"kind":"jacuzzi","lat":45.9,"lng":6.8}`)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("kind invalide : code = %d, attendu 400", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/trails/balcon-de-chamonix-101/checkpoints",
		me.AccessToken, `{"kind":"eau","lat":123,"lng":6.8}`)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("lat invalide : code = %d, attendu 400", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/trails/inconnu/checkpoints",
		me.AccessToken, `{"kind":"eau","lat":45.9,"lng":6.8}`)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("sentier inconnu : code = %d, attendu 404", rec.Code)
	}

	// Liste : mes checkpoints, ordonnés par création.
	rec, body = get(t, h, "/v1/trails/balcon-de-chamonix-101/checkpoints", me.AccessToken)
	var list struct {
		Checkpoints []Checkpoint `json:"checkpoints"`
	}
	if err := json.Unmarshal(body, &list); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("GET : code %d, %s (err %v)", rec.Code, body, err)
	}
	if len(list.Checkpoints) != 1 || list.Checkpoints[0].ID != created.ID {
		t.Fatalf("liste inattendue : %+v", list.Checkpoints)
	}

	// Un autre utilisateur ne voit pas mes checkpoints et ne peut pas les supprimer.
	other, err := authSvc.RegisterVerified(t.Context(), "paul@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register (2) : %v", err)
	}
	rec, body = get(t, h, "/v1/trails/balcon-de-chamonix-101/checkpoints", other.AccessToken)
	_ = json.Unmarshal(body, &list)
	if len(list.Checkpoints) != 0 {
		t.Fatalf("les checkpoints doivent être personnels : %+v", list.Checkpoints)
	}
	rec, _ = doJSON(t, h, http.MethodDelete, "/v1/me/checkpoints/"+created.ID, other.AccessToken, "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("DELETE par un tiers : code = %d, attendu 404", rec.Code)
	}

	// Suppression par le propriétaire.
	rec, _ = doJSON(t, h, http.MethodDelete, "/v1/me/checkpoints/"+created.ID, me.AccessToken, "")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE : code = %d, attendu 204", rec.Code)
	}
	_, body = get(t, h, "/v1/trails/balcon-de-chamonix-101/checkpoints", me.AccessToken)
	_ = json.Unmarshal(body, &list)
	if len(list.Checkpoints) != 0 {
		t.Fatalf("checkpoint non supprimé : %+v", list.Checkpoints)
	}
}

func TestBivouacSpotsEndpoint(t *testing.T) {
	h, _, pool := newTestRouterWithPool(t)

	_, err := pool.Exec(t.Context(), `
		INSERT INTO bivouac_spots (trail_id, geom, along_m, elevation_m, slope_pct, water_dist_m, score)
		SELECT id, ST_SetSRID(ST_MakePoint(6.88, 45.925), 4326), 1200, 1180, 3.5, 220, 0.82
		FROM trails WHERE slug = 'balcon-de-chamonix-101'`)
	if err != nil {
		t.Fatalf("insertion spot : %v", err)
	}
	_, err = pool.Exec(t.Context(), `
		INSERT INTO bivouac_spots (trail_id, geom, along_m, elevation_m, slope_pct, water_dist_m, score)
		SELECT id, ST_SetSRID(ST_MakePoint(6.875, 45.922), 4326), 400, 1050, 5.0, NULL, 0.6
		FROM trails WHERE slug = 'balcon-de-chamonix-101'`)
	if err != nil {
		t.Fatalf("insertion spot 2 : %v", err)
	}

	// Public : pas de token nécessaire.
	rec, body := get(t, h, "/v1/trails/balcon-de-chamonix-101/bivouac-spots", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET : code = %d (%s)", rec.Code, body)
	}
	var out struct {
		Spots []BivouacSpot `json:"spots"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Spots) != 2 {
		t.Fatalf("attendu 2 spots, obtenu %d", len(out.Spots))
	}
	if out.Spots[0].AlongM != 400 || out.Spots[1].AlongM != 1200 {
		t.Fatalf("spots non ordonnés par along_m : %+v", out.Spots)
	}
	if out.Spots[0].WaterDistM != nil {
		t.Fatalf("waterDistM du spot 1 doit être null : %+v", out.Spots[0])
	}
	if out.Spots[1].WaterDistM == nil || *out.Spots[1].WaterDistM != 220 {
		t.Fatalf("waterDistM du spot 2 inattendu : %+v", out.Spots[1])
	}
	if out.Spots[1].Lat < 45.9249 || out.Spots[1].Lat > 45.9251 {
		t.Fatalf("lat inattendue : %+v", out.Spots[1])
	}

	rec, _ = get(t, h, "/v1/trails/inconnu/bivouac-spots", "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("slug inconnu : code = %d, attendu 404", rec.Code)
	}
}
