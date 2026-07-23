package trips

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"enpleinair/api/internal/auth"
)

// Fixture : un sentier court au départ de Chamonix (longueur 2 500 m — borne
// supérieure des coupures dans les tests de validation).
const fixturesSQL = `
INSERT INTO trails (osm_relation_id, slug, name, ref, description, geom, geom_simplified,
	length_m, ascent_m, descent_m, duration_est_min, effort_level, elevation_profile)
VALUES
 (101, 'balcon-de-chamonix-101', 'Balcon de Chamonix', 'PR', 'Belle boucle familiale.',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  2500, 300, 300, 90, 1, '[[0,1000],[1250,1200],[2500,1000]]')
`

func newTestRouter(t *testing.T) (http.Handler, *auth.Service, *pgxpool.Pool) {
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

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(NewPgStore(pool)).Mount(r, authHandler.RequireAuth)
	})
	return r, authSvc, pool
}

func trailID(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	if err := pool.QueryRow(context.Background(),
		`SELECT id FROM trails WHERE slug = 'balcon-de-chamonix-101'`,
	).Scan(&id); err != nil {
		t.Fatalf("trail : %v", err)
	}
	return id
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

func errCode(t *testing.T, body []byte) string {
	t.Helper()
	var e struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(body, &e)
	return e.Code
}

func TestTripsRequireAuth(t *testing.T) {
	h, _, _ := newTestRouter(t)
	rec, _ := doJSON(t, h, http.MethodGet, "/v1/me/trips", "", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("GET sans token : code = %d, attendu 401", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/me/trips", "", `{}`)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("POST sans token : code = %d, attendu 401", rec.Code)
	}
}

func TestTripLifecycle(t *testing.T) {
	h, authSvc, pool := newTestRouter(t)
	me, err := authSvc.RegisterVerified(t.Context(), "marie@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register : %v", err)
	}
	tID := trailID(t, pool)

	// Création.
	rec, body := doJSON(t, h, http.MethodPost, "/v1/me/trips", me.AccessToken,
		fmt.Sprintf(`{"trailId":%q,"days":2,"partySize":2,"startDate":"2026-07-15","cuts":[1200]}`, tID))
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST : code = %d (%s)", rec.Code, body)
	}
	var created Trip
	if err := json.Unmarshal(body, &created); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if created.ID == "" || created.Days != 2 || created.PartySize != 2 {
		t.Fatalf("trip créé inattendu : %+v", created)
	}
	if created.StartDate == nil || *created.StartDate != "2026-07-15" {
		t.Fatalf("startDate inattendue : %+v", created.StartDate)
	}
	if len(created.Cuts) != 1 || created.Cuts[0] != 1200 {
		t.Fatalf("cuts inattendues : %+v", created.Cuts)
	}
	if created.Trail.Slug != "balcon-de-chamonix-101" || created.Trail.LengthM != 2500 {
		t.Fatalf("résumé sentier inattendu : %+v", created.Trail)
	}
	if len(created.CheckedItems) != 0 {
		t.Fatalf("checklist initiale non vide : %+v", created.CheckedItems)
	}

	// Liste et détail.
	rec, body = doJSON(t, h, http.MethodGet, "/v1/me/trips", me.AccessToken, "")
	var list struct {
		Trips []Trip `json:"trips"`
	}
	if err := json.Unmarshal(body, &list); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("GET liste : code %d, %s (err %v)", rec.Code, body, err)
	}
	if len(list.Trips) != 1 || list.Trips[0].ID != created.ID {
		t.Fatalf("liste inattendue : %+v", list.Trips)
	}
	rec, body = doJSON(t, h, http.MethodGet, "/v1/me/trips/"+created.ID, me.AccessToken, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET détail : code = %d (%s)", rec.Code, body)
	}

	// PATCH partiel : seulement la checklist — le reste ne bouge pas.
	rec, body = doJSON(t, h, http.MethodPatch, "/v1/me/trips/"+created.ID, me.AccessToken,
		`{"checkedItems":["tente","duvet"]}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("PATCH checklist : code = %d (%s)", rec.Code, body)
	}
	var patched Trip
	_ = json.Unmarshal(body, &patched)
	if len(patched.CheckedItems) != 2 || patched.Days != 2 || patched.Cuts[0] != 1200 {
		t.Fatalf("PATCH partiel inattendu : %+v", patched)
	}

	// PATCH jours + coupures cohérents.
	rec, body = doJSON(t, h, http.MethodPatch, "/v1/me/trips/"+created.ID, me.AccessToken,
		`{"days":3,"cuts":[800,1600]}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("PATCH jours : code = %d (%s)", rec.Code, body)
	}
	_ = json.Unmarshal(body, &patched)
	if patched.Days != 3 || len(patched.Cuts) != 2 || len(patched.CheckedItems) != 2 {
		t.Fatalf("PATCH jours inattendu : %+v", patched)
	}

	// Effacement de la date de départ (struct fraîche : omitempty ne
	// réécrit pas un champ existant à l'unmarshal).
	rec, body = doJSON(t, h, http.MethodPatch, "/v1/me/trips/"+created.ID, me.AccessToken,
		`{"startDate":""}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("PATCH date : code = %d (%s)", rec.Code, body)
	}
	var cleared Trip
	_ = json.Unmarshal(body, &cleared)
	if cleared.StartDate != nil {
		t.Fatalf("startDate non effacée : %+v", cleared.StartDate)
	}

	// Suppression.
	rec, _ = doJSON(t, h, http.MethodDelete, "/v1/me/trips/"+created.ID, me.AccessToken, "")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("DELETE : code = %d", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodGet, "/v1/me/trips/"+created.ID, me.AccessToken, "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("GET après DELETE : code = %d, attendu 404", rec.Code)
	}
}

func TestTripValidation(t *testing.T) {
	h, authSvc, pool := newTestRouter(t)
	me, err := authSvc.RegisterVerified(t.Context(), "marie@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register : %v", err)
	}
	tID := trailID(t, pool)

	cases := []struct {
		name, body, wantCode string
		wantStatus           int
	}{
		{"days trop petit", fmt.Sprintf(`{"trailId":%q,"days":0,"partySize":1,"cuts":[]}`, tID), "invalid_days", 400},
		{"days trop grand", fmt.Sprintf(`{"trailId":%q,"days":31,"partySize":1,"cuts":[]}`, tID), "invalid_days", 400},
		{"partySize nul", fmt.Sprintf(`{"trailId":%q,"days":1,"partySize":0,"cuts":[]}`, tID), "invalid_party_size", 400},
		{"partySize trop grand", fmt.Sprintf(`{"trailId":%q,"days":1,"partySize":13,"cuts":[]}`, tID), "invalid_party_size", 400},
		{"mauvais nombre de coupures", fmt.Sprintf(`{"trailId":%q,"days":3,"partySize":1,"cuts":[800]}`, tID), "invalid_cuts", 400},
		{"coupures non croissantes", fmt.Sprintf(`{"trailId":%q,"days":3,"partySize":1,"cuts":[1600,800]}`, tID), "invalid_cuts", 400},
		{"coupure hors tracé", fmt.Sprintf(`{"trailId":%q,"days":2,"partySize":1,"cuts":[2500]}`, tID), "invalid_cuts", 400},
		{"coupure nulle", fmt.Sprintf(`{"trailId":%q,"days":2,"partySize":1,"cuts":[0]}`, tID), "invalid_cuts", 400},
		{"date malformée", fmt.Sprintf(`{"trailId":%q,"days":1,"partySize":1,"startDate":"15/07/2026","cuts":[]}`, tID), "invalid_start_date", 400},
		{"sentier inconnu", `{"trailId":"00000000-0000-0000-0000-000000000000","days":1,"partySize":1,"cuts":[]}`, "not_found", 404},
	}
	for _, c := range cases {
		rec, body := doJSON(t, h, http.MethodPost, "/v1/me/trips", me.AccessToken, c.body)
		if rec.Code != c.wantStatus || errCode(t, body) != c.wantCode {
			t.Fatalf("%s : code = %d / %s, attendu %d / %s", c.name, rec.Code, errCode(t, body), c.wantStatus, c.wantCode)
		}
	}

	// Checklist démesurée.
	items := make([]string, 201)
	for i := range items {
		items[i] = fmt.Sprintf("item-%d", i)
	}
	raw, _ := json.Marshal(items)
	rec, body := doJSON(t, h, http.MethodPost, "/v1/me/trips", me.AccessToken,
		fmt.Sprintf(`{"trailId":%q,"days":1,"partySize":1,"cuts":[]}`, tID))
	if rec.Code != http.StatusCreated {
		t.Fatalf("POST valide : code = %d (%s)", rec.Code, body)
	}
	var created Trip
	_ = json.Unmarshal(body, &created)
	rec, body = doJSON(t, h, http.MethodPatch, "/v1/me/trips/"+created.ID, me.AccessToken,
		fmt.Sprintf(`{"checkedItems":%s}`, raw))
	if rec.Code != http.StatusBadRequest || errCode(t, body) != "invalid_checked_items" {
		t.Fatalf("checklist démesurée : code = %d / %s", rec.Code, errCode(t, body))
	}

	// PATCH incohérent : jours changés sans les coupures.
	rec, body = doJSON(t, h, http.MethodPatch, "/v1/me/trips/"+created.ID, me.AccessToken,
		`{"days":4}`)
	if rec.Code != http.StatusBadRequest || errCode(t, body) != "invalid_cuts" {
		t.Fatalf("PATCH incohérent : code = %d / %s", rec.Code, errCode(t, body))
	}
}

func TestTripIsolationBetweenUsers(t *testing.T) {
	h, authSvc, pool := newTestRouter(t)
	me, err := authSvc.RegisterVerified(t.Context(), "marie@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register : %v", err)
	}
	other, err := authSvc.RegisterVerified(t.Context(), "paul@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register (2) : %v", err)
	}
	tID := trailID(t, pool)

	_, body := doJSON(t, h, http.MethodPost, "/v1/me/trips", me.AccessToken,
		fmt.Sprintf(`{"trailId":%q,"days":1,"partySize":1,"cuts":[]}`, tID))
	var created Trip
	_ = json.Unmarshal(body, &created)

	rec, body := doJSON(t, h, http.MethodGet, "/v1/me/trips", other.AccessToken, "")
	var list struct {
		Trips []Trip `json:"trips"`
	}
	_ = json.Unmarshal(body, &list)
	if rec.Code != http.StatusOK || len(list.Trips) != 0 {
		t.Fatalf("les trips doivent être personnels : %+v", list.Trips)
	}
	for _, method := range []string{http.MethodGet, http.MethodPatch, http.MethodDelete} {
		payload := ""
		if method == http.MethodPatch {
			payload = `{"checkedItems":[]}`
		}
		rec, _ := doJSON(t, h, method, "/v1/me/trips/"+created.ID, other.AccessToken, payload)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s par un tiers : code = %d, attendu 404", method, rec.Code)
		}
	}
}
