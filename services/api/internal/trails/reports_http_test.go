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
)

// ugcRouter monte le catalogue + « mes traces » + l'admin, et rend une trace
// publiée par Alice : le terrain commun des tests de signalement et de masquage.
type ugcFixture struct {
	router      http.Handler
	pool        *pgxpool.Pool
	slug        string
	trailID     string
	alice, bob  string
	adminToken  string
	publicSlug2 string
}

func newUGCFixture(t *testing.T) ugcFixture {
	t.Helper()
	store, pool := newTestStore(t)

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	mine := NewMineHandler(store, nil, failingWaterways{})
	mine.pois = &fakePoiFetcher{}
	enriched := make(chan string, 2)
	mine.enrichDone = func(slug string) { enriched <- slug }

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
		mine.Mount(r, authHandler.RequireAuth)
		NewAdminHandler(store, nil, failingWaterways{}).
			Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	alice, err := authSvc.RegisterVerified(ctx, "alice@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}
	bob, err := authSvc.RegisterVerified(ctx, "bob@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register bob : %v", err)
	}
	admin, err := authSvc.RegisterVerified(ctx, "admin@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register admin : %v", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE users SET role='admin' WHERE email='admin@example.org'`); err != nil {
		t.Fatalf("promotion : %v", err)
	}

	// Alice importe deux traces et en publie une seule.
	rec, body := adminJSON(t, r, http.MethodPost, "/v1/me/trails", importBody(t, "Trace d'Alice"), alice.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	awaitEnrichment(t, enriched)
	id, _ := body["id"].(string)
	slug, _ := body["slug"].(string)
	if rec, _ := adminJSON(t, r, http.MethodPatch, "/v1/me/trails/"+id,
		`{"visibility":"public"}`, alice.AccessToken); rec.Code != http.StatusOK {
		t.Fatalf("publication : code = %d", rec.Code)
	}

	rec, body2 := adminJSON(t, r, http.MethodPost, "/v1/me/trails", importBody(t, "Autre trace d'Alice"), alice.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("second import : code = %d : %v", rec.Code, body2)
	}
	awaitEnrichment(t, enriched)
	id2, _ := body2["id"].(string)
	slug2, _ := body2["slug"].(string)
	if rec, _ := adminJSON(t, r, http.MethodPatch, "/v1/me/trails/"+id2,
		`{"visibility":"public"}`, alice.AccessToken); rec.Code != http.StatusOK {
		t.Fatalf("seconde publication : code = %d", rec.Code)
	}

	return ugcFixture{
		router: r, pool: pool, slug: slug, trailID: id,
		alice: alice.AccessToken, bob: bob.AccessToken, adminToken: admin.AccessToken,
		publicSlug2: slug2,
	}
}

// reportJSON envoie une requête en maîtrisant l'IP source : l'anti-spam et la
// déduplication des signalements anonymes reposent dessus.
func reportJSON(t *testing.T, h http.Handler, path, body, bearer, remoteAddr string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	if remoteAddr != "" {
		req.RemoteAddr = remoteAddr
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var decoded map[string]any
	if rec.Body.Len() > 0 {
		_ = json.Unmarshal(rec.Body.Bytes(), &decoded)
	}
	return rec, decoded
}

func countReports(t *testing.T, pool *pgxpool.Pool) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM trail_reports`).Scan(&n); err != nil {
		t.Fatalf("comptage : %v", err)
	}
	return n
}

// TestReportTrailAnonymousAndDedup : le signalement doit marcher sans compte
// (le catalogue se consulte sans compte), rester idempotent pour un même
// émetteur, et rejeter les corps invalides.
func TestReportTrailAnonymousAndDedup(t *testing.T) {
	f := newUGCFixture(t)
	url := "/v1/trails/" + f.slug + "/report"

	rec, _ := reportJSON(t, f.router, url, `{"reason":"danger","comment":"passage effondré"}`, "", "203.0.113.7:5000")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("signalement anonyme : code = %d, attendu 202", rec.Code)
	}
	if n := countReports(t, f.pool); n != 1 {
		t.Fatalf("signalements en base = %d, attendu 1", n)
	}

	// Même émetteur (même IP, port différent) : réponse identique, aucun doublon.
	rec, _ = reportJSON(t, f.router, url, `{"reason":"spam"}`, "", "203.0.113.7:6001")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("doublon : code = %d, attendu 202", rec.Code)
	}
	if n := countReports(t, f.pool); n != 1 {
		t.Fatalf("après doublon, signalements = %d, attendu 1", n)
	}

	// Une autre IP crée bien un second signalement.
	rec, _ = reportJSON(t, f.router, url, `{"reason":"autre"}`, "", "198.51.100.4:5000")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("autre émetteur : code = %d, attendu 202", rec.Code)
	}
	if n := countReports(t, f.pool); n != 2 {
		t.Fatalf("signalements = %d, attendu 2", n)
	}

	// Corps invalides.
	for _, tc := range []struct{ name, body, code string }{
		{"motif inconnu", `{"reason":"n-importe-quoi"}`, "invalid_reason"},
		{"commentaire trop long", `{"reason":"autre","comment":"` + strings.Repeat("é", 501) + `"}`, "invalid_comment"},
		{"json illisible", `pas du json`, "malformed_json"},
	} {
		rec, body := reportJSON(t, f.router, url, tc.body, "", "203.0.113.9:5000")
		if rec.Code != http.StatusBadRequest || body["code"] != tc.code {
			t.Fatalf("%s : code = %d / %v, attendu 400 / %s", tc.name, rec.Code, body["code"], tc.code)
		}
	}

	// Sentier inexistant → 404.
	rec, _ = reportJSON(t, f.router, "/v1/trails/sentier-fantome/report", `{"reason":"autre"}`, "", "203.0.113.11:5000")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("sentier inexistant : code = %d, attendu 404", rec.Code)
	}
}

// TestReportPrivateTrailNotFound : une trace privée n'est pas signalable — elle
// n'est visible de personne d'autre que son propriétaire.
func TestReportPrivateTrailNotFound(t *testing.T) {
	f := newUGCFixture(t)

	rec, body := adminJSON(t, f.router, http.MethodPost, "/v1/me/trails",
		importBody(t, "Trace privée de Bob"), f.bob)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d", rec.Code)
	}
	slug, _ := body["slug"].(string)

	rec, _ = reportJSON(t, f.router, "/v1/trails/"+slug+"/report", `{"reason":"autre"}`, "", "203.0.113.20:5000")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("trace privée : code = %d, attendu 404", rec.Code)
	}
}

// TestReportRateLimitWindow : au-delà de la fenêtre, l'émetteur est bloqué même
// s'il vise des sentiers différents.
func TestReportRateLimitWindow(t *testing.T) {
	f := newUGCFixture(t)
	const ip = "203.0.113.30:5000"

	// Il faut plus de cibles que le quota : la déduplication interdit de
	// signaler deux fois le même sentier. On duplique donc les sentiers publics
	// existants pour disposer d'assez de slugs distincts.
	if _, err := f.pool.Exec(context.Background(), `
		INSERT INTO trails (slug, name, geom, geom_simplified, length_m, visibility)
		SELECT t.slug || '-copie-' || g, t.name, t.geom, t.geom_simplified, t.length_m, 'public'
		FROM trails t, generate_series(1, 3) g
		WHERE t.visibility = 'public' AND t.deleted_at IS NULL AND t.owner_id IS NULL`,
	); err != nil {
		t.Fatalf("duplication de sentiers : %v", err)
	}

	var slugs []string
	rows, err := f.pool.Query(context.Background(),
		`SELECT slug FROM trails WHERE visibility='public' AND deleted_at IS NULL LIMIT 10`)
	if err != nil {
		t.Fatalf("slugs : %v", err)
	}
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatalf("scan : %v", err)
		}
		slugs = append(slugs, s)
	}
	rows.Close()
	if len(slugs) <= maxReportsPerWindow {
		t.Fatalf("il faut plus de %d sentiers publics pour ce test, %d trouvés",
			maxReportsPerWindow, len(slugs))
	}

	for i := 0; i < maxReportsPerWindow; i++ {
		rec, _ := reportJSON(t, f.router, "/v1/trails/"+slugs[i]+"/report", `{"reason":"autre"}`, "", ip)
		if rec.Code != http.StatusAccepted {
			t.Fatalf("signalement %d : code = %d, attendu 202", i+1, rec.Code)
		}
	}
	rec, body := reportJSON(t, f.router, "/v1/trails/"+slugs[maxReportsPerWindow]+"/report",
		`{"reason":"autre"}`, "", ip)
	if rec.Code != http.StatusTooManyRequests || body["code"] != "too_many_reports" {
		t.Fatalf("dépassement : code = %d / %v, attendu 429 / too_many_reports", rec.Code, body["code"])
	}

	// Un autre émetteur n'est pas affecté par le quota du premier.
	rec, _ = reportJSON(t, f.router, "/v1/trails/"+slugs[maxReportsPerWindow]+"/report",
		`{"reason":"autre"}`, "", "198.51.100.77:5000")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("autre émetteur : code = %d, attendu 202", rec.Code)
	}
}

// TestReportSignedInUsesUserKey : connecté, l'émetteur est identifié par son
// compte — son signalement est tracé, et changer d'IP ne contourne pas la
// déduplication.
func TestReportSignedInUsesUserKey(t *testing.T) {
	f := newUGCFixture(t)
	url := "/v1/trails/" + f.slug + "/report"

	rec, _ := reportJSON(t, f.router, url, `{"reason":"droits"}`, f.bob, "203.0.113.40:5000")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("signalement connecté : code = %d, attendu 202", rec.Code)
	}
	var reporterID *string
	if err := f.pool.QueryRow(context.Background(),
		`SELECT reporter_id FROM trail_reports`).Scan(&reporterID); err != nil {
		t.Fatalf("lecture : %v", err)
	}
	if reporterID == nil {
		t.Fatal("reporter_id doit être renseigné pour un émetteur connecté")
	}

	// Même compte depuis une autre IP : toujours pas de doublon.
	rec, _ = reportJSON(t, f.router, url, `{"reason":"spam"}`, f.bob, "198.51.100.50:5000")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("doublon connecté : code = %d, attendu 202", rec.Code)
	}
	if n := countReports(t, f.pool); n != 1 {
		t.Fatalf("signalements = %d, attendu 1", n)
	}
}

// TestAdminReportQueue : la file de modération est réservée aux admins, expose
// le sentier visé, et une clôture est définitive.
func TestAdminReportQueue(t *testing.T) {
	f := newUGCFixture(t)

	rec, _ := reportJSON(t, f.router, "/v1/trails/"+f.slug+"/report",
		`{"reason":"danger","comment":"pont emporté"}`, "", "203.0.113.60:5000")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("signalement : code = %d", rec.Code)
	}

	// Un utilisateur ordinaire n'accède pas à la file ; l'anonyme non plus.
	if rec, _ := adminJSON(t, f.router, http.MethodGet, "/v1/admin/reports", "", f.bob); rec.Code != http.StatusForbidden {
		t.Fatalf("file (user) : code = %d, attendu 403", rec.Code)
	}
	if rec, _ := adminJSON(t, f.router, http.MethodGet, "/v1/admin/reports", "", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("file (anonyme) : code = %d, attendu 401", rec.Code)
	}

	rec, body := adminJSON(t, f.router, http.MethodGet, "/v1/admin/reports", "", f.adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("file (admin) : code = %d", rec.Code)
	}
	list, _ := body["reports"].([]any)
	if len(list) != 1 {
		t.Fatalf("signalements listés = %d, attendu 1 : %v", len(list), body)
	}
	first, _ := list[0].(map[string]any)
	if first["trailSlug"] != f.slug || first["reason"] != "danger" || first["status"] != "open" {
		t.Fatalf("signalement inattendu : %v", first)
	}
	if first["trailDeleted"] != false {
		t.Fatalf("trailDeleted = %v, attendu false", first["trailDeleted"])
	}
	reportID, _ := first["id"].(string)

	// Statut invalide → 400.
	rec, errBody := adminJSON(t, f.router, http.MethodPatch, "/v1/admin/reports/"+reportID,
		`{"status":"peut-etre"}`, f.adminToken)
	if rec.Code != http.StatusBadRequest || errBody["code"] != "invalid_status" {
		t.Fatalf("statut invalide : code = %d / %v", rec.Code, errBody["code"])
	}

	// Clôture, puis seconde clôture refusée.
	if rec, _ := adminJSON(t, f.router, http.MethodPatch, "/v1/admin/reports/"+reportID,
		`{"status":"resolved"}`, f.adminToken); rec.Code != http.StatusOK {
		t.Fatalf("clôture : code = %d", rec.Code)
	}
	if rec, _ := adminJSON(t, f.router, http.MethodPatch, "/v1/admin/reports/"+reportID,
		`{"status":"rejected"}`, f.adminToken); rec.Code != http.StatusNotFound {
		t.Fatalf("re-clôture : code = %d, attendu 404", rec.Code)
	}

	// Par défaut la file ne montre que les signalements ouverts.
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/admin/reports", "", f.adminToken)
	if list, _ := body["reports"].([]any); len(list) != 0 {
		t.Fatalf("file après clôture = %d, attendu 0", len(list))
	}
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/admin/reports?status=resolved", "", f.adminToken)
	if list, _ := body["reports"].([]any); len(list) != 1 {
		t.Fatalf("file resolved = %d, attendu 1", len(list))
	}
}

// TestAdminReportSurvivesTrailDeletion : supprimer le sentier ne doit pas faire
// disparaître le signalement de la file — le modérateur doit pouvoir le clore.
func TestAdminReportSurvivesTrailDeletion(t *testing.T) {
	f := newUGCFixture(t)

	if rec, _ := reportJSON(t, f.router, "/v1/trails/"+f.slug+"/report",
		`{"reason":"droits"}`, "", "203.0.113.70:5000"); rec.Code != http.StatusAccepted {
		t.Fatal("signalement initial échoué")
	}
	if rec, _ := adminJSON(t, f.router, http.MethodDelete, "/v1/admin/trails/"+f.trailID,
		"", f.adminToken); rec.Code != http.StatusNoContent {
		t.Fatalf("suppression du sentier : code = %d", rec.Code)
	}

	_, body := adminJSON(t, f.router, http.MethodGet, "/v1/admin/reports", "", f.adminToken)
	list, _ := body["reports"].([]any)
	if len(list) != 1 {
		t.Fatalf("signalements = %d, attendu 1 après suppression du sentier", len(list))
	}
	if first, _ := list[0].(map[string]any); first["trailDeleted"] != true {
		t.Fatalf("trailDeleted = %v, attendu true", first["trailDeleted"])
	}
}
