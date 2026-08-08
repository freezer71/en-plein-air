package trails

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/auth"
)

// newContentTestRouter monte le catalogue public, l'administration et les
// traces personnelles : la modération de contenu se juge sur les trois à la
// fois (ce qu'un admin voit, ce que le public voit, ce que l'auteur garde).
// Renvoie les jetons de l'admin et d'Alice, plus l'identifiant d'Alice.
func newContentTestRouter(t *testing.T) (http.Handler, string, string, string, *pgxpool.Pool) {
	t.Helper()
	store, pool := newTestStore(t)

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
		NewMineHandler(store, nil, failingWaterways{}).Mount(r, authHandler.RequireAuth)
		NewAdminHandler(store, nil, failingWaterways{}).
			Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	adminPair, err := authSvc.RegisterVerified(ctx, "moderateur@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register admin : %v", err)
	}
	if _, err := pool.Exec(ctx,
		`UPDATE users SET role='admin' WHERE email='moderateur@example.org'`); err != nil {
		t.Fatalf("promotion : %v", err)
	}
	alicePair, err := authSvc.RegisterVerified(ctx, "alice@example.org", "un mot de passe solide", "Alice Randonneuse")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}
	var aliceID string
	if err := pool.QueryRow(ctx,
		`SELECT id FROM users WHERE email='alice@example.org'`).Scan(&aliceID); err != nil {
		t.Fatalf("id alice : %v", err)
	}
	return r, adminPair.AccessToken, alicePair.AccessToken, aliceID, pool
}

// insertUserTrail pose une trace appartenant à un utilisateur et renvoie son id.
func insertUserTrail(t *testing.T, pool *pgxpool.Pool, ownerID, slug, name, visibility string) string {
	t.Helper()
	var id string
	err := pool.QueryRow(context.Background(), `
		INSERT INTO trails (slug, name, geom, geom_simplified, length_m, ascent_m,
			duration_est_min, effort_level, elevation_profile, owner_id, visibility)
		VALUES ($1, $2,
			ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
			ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
			1500, 200, 60, 2, '[[0,1000],[1500,1200]]', $3, $4)
		RETURNING id`, slug, name, ownerID, visibility).Scan(&id)
	if err != nil {
		t.Fatalf("trace %s : %v", slug, err)
	}
	return id
}

// slugsOf extrait les slugs d'une réponse {"trails": [...]}.
func slugsOf(body map[string]any) []string {
	list, _ := body["trails"].([]any)
	out := make([]string, 0, len(list))
	for _, item := range list {
		if m, ok := item.(map[string]any); ok {
			if s, ok := m["slug"].(string); ok {
				out = append(out, s)
			}
		}
	}
	return out
}

func contains(list []string, want string) bool {
	for _, s := range list {
		if s == want {
			return true
		}
	}
	return false
}

func TestAdminListTrailsFilters(t *testing.T) {
	h, adminToken, _, aliceID, pool := newContentTestRouter(t)
	insertUserTrail(t, pool, aliceID, "trace-alice-publiee", "Trace d'Alice publiée", "public")
	insertUserTrail(t, pool, aliceID, "trace-alice-privee", "Trace d'Alice privée", "private")

	// Sans filtre : catalogue (2 fixtures) et traces d'Alice (2), y compris la privée.
	rec, body := adminJSON(t, h, http.MethodGet, "/v1/admin/trails", "", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %v", rec.Code, body)
	}
	if slugs := slugsOf(body); len(slugs) != 4 {
		t.Fatalf("sans filtre : %d contenus (%v), attendu 4", len(slugs), slugs)
	}

	// Catalogue seul : aucune trace d'utilisateur, et pas d'auteur exposé.
	_, body = adminJSON(t, h, http.MethodGet, "/v1/admin/trails?source=catalogue", "", adminToken)
	list, _ := body["trails"].([]any)
	if len(list) != 2 {
		t.Fatalf("catalogue : %d contenus, attendu 2", len(list))
	}
	for _, item := range list {
		m, _ := item.(map[string]any)
		if m["ownerId"] != nil || m["ownerEmail"] != nil {
			t.Fatalf("un sentier de catalogue ne doit pas porter d'auteur : %v", m)
		}
	}

	// Traces d'utilisateurs publiées : une seule, avec son auteur.
	_, body = adminJSON(t, h, http.MethodGet,
		"/v1/admin/trails?source=utilisateurs&visibility=public", "", adminToken)
	list, _ = body["trails"].([]any)
	if len(list) != 1 {
		t.Fatalf("traces publiées : %d, attendu 1", len(list))
	}
	trace, _ := list[0].(map[string]any)
	if trace["slug"] != "trace-alice-publiee" {
		t.Fatalf("slug = %v", trace["slug"])
	}
	if trace["ownerEmail"] != "alice@example.org" ||
		trace["ownerDisplayName"] != "Alice Randonneuse" {
		t.Fatalf("auteur manquant : %v", trace)
	}
	if trace["enrichmentStatus"] == nil || trace["createdAt"] == nil {
		t.Fatalf("statut d'enrichissement ou date absents : %v", trace)
	}

	// Par auteur, puis par nom.
	_, body = adminJSON(t, h, http.MethodGet, "/v1/admin/trails?ownerId="+aliceID, "", adminToken)
	if slugs := slugsOf(body); len(slugs) != 2 {
		t.Fatalf("par auteur : %d contenus (%v), attendu 2", len(slugs), slugs)
	}
	_, body = adminJSON(t, h, http.MethodGet, "/v1/admin/trails?q=balcon", "", adminToken)
	if slugs := slugsOf(body); len(slugs) != 1 || !contains(slugs, "balcon-de-chamonix-101") {
		t.Fatalf("recherche : %v", slugs)
	}

	// Paramètres invalides.
	for _, tc := range []struct{ query, code string }{
		{"source=nimporte", "invalid_source"},
		{"visibility=secret", "invalid_visibility"},
		{"ownerId=abc", "invalid_owner"},
		{"limit=0", "invalid_limit"},
		{"offset=-1", "invalid_offset"},
	} {
		rec, body := adminJSON(t, h, http.MethodGet, "/v1/admin/trails?"+tc.query, "", adminToken)
		if rec.Code != http.StatusBadRequest || body["code"] != tc.code {
			t.Fatalf("%s : code = %d / %v, attendu 400 / %s", tc.query, rec.Code, body["code"], tc.code)
		}
	}

	// Pagination : nextOffset sur page pleine seulement.
	_, body = adminJSON(t, h, http.MethodGet, "/v1/admin/trails?limit=3", "", adminToken)
	if next, _ := body["nextOffset"].(float64); next != 3 {
		t.Fatalf("nextOffset = %v, attendu 3", body["nextOffset"])
	}
	_, body = adminJSON(t, h, http.MethodGet, "/v1/admin/trails?limit=3&offset=3", "", adminToken)
	if body["nextOffset"] != nil {
		t.Fatalf("nextOffset = %v, attendu null", body["nextOffset"])
	}
}

func TestAdminListTrailsCountsOpenReports(t *testing.T) {
	h, adminToken, _, _, pool := newContentTestRouter(t)

	// Un signalement ouvert et un clos sur le même sentier : seul l'ouvert compte.
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO trail_reports (trail_id, reporter_key, reason, comment, status)
		SELECT id, 'test-a', 'spam', '', 'open' FROM trails WHERE slug = 'balcon-de-chamonix-101'
		UNION ALL
		SELECT id, 'test-b', 'danger', '', 'resolved' FROM trails WHERE slug = 'balcon-de-chamonix-101'`,
	); err != nil {
		t.Fatalf("signalements : %v", err)
	}

	_, body := adminJSON(t, h, http.MethodGet, "/v1/admin/trails?q=balcon", "", adminToken)
	list, _ := body["trails"].([]any)
	if len(list) != 1 {
		t.Fatalf("len = %d, attendu 1", len(list))
	}
	trail, _ := list[0].(map[string]any)
	if got, _ := trail["openReportsCount"].(float64); got != 1 {
		t.Fatalf("openReportsCount = %v, attendu 1", trail["openReportsCount"])
	}
}

func TestAdminUnpublishUserTrail(t *testing.T) {
	h, adminToken, aliceToken, aliceID, pool := newContentTestRouter(t)
	id := insertUserTrail(t, pool, aliceID, "trace-a-moderer", "Trace à modérer", "public")

	// Elle est bien publique au départ.
	rec, _ := adminJSON(t, h, http.MethodGet, "/v1/trails/trace-a-moderer", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("avant dépublication : code = %d, attendu 200", rec.Code)
	}

	rec, body := adminJSON(t, h, http.MethodPatch, "/v1/admin/trails/"+id,
		`{"visibility":"private"}`, adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("dépublication : code = %d : %v", rec.Code, body)
	}

	// Invisible du public…
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/trails/trace-a-moderer", "", "")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("après dépublication (anonyme) : code = %d, attendu 404", rec.Code)
	}
	_, body = adminJSON(t, h, http.MethodGet, "/v1/trails", "", "")
	if contains(slugsOf(body), "trace-a-moderer") {
		t.Fatal("la trace dépubliée ne doit plus apparaître dans le catalogue")
	}

	// … mais toujours là pour son auteur : dépublier n'est pas supprimer.
	_, body = adminJSON(t, h, http.MethodGet, "/v1/me/trails", "", aliceToken)
	if !contains(slugsOf(body), "trace-a-moderer") {
		t.Fatalf("l'auteur doit conserver sa trace : %v", slugsOf(body))
	}

	// Republication.
	rec, _ = adminJSON(t, h, http.MethodPatch, "/v1/admin/trails/"+id,
		`{"visibility":"public"}`, adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("republication : code = %d", rec.Code)
	}
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/trails/trace-a-moderer", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("après republication : code = %d, attendu 200", rec.Code)
	}

	// Valeur invalide.
	rec, body = adminJSON(t, h, http.MethodPatch, "/v1/admin/trails/"+id,
		`{"visibility":"secret"}`, adminToken)
	if rec.Code != http.StatusBadRequest || body["code"] != "invalid_visibility" {
		t.Fatalf("visibilité invalide : code = %d / %v", rec.Code, body["code"])
	}
}

// Un sentier de catalogue dépublié n'a pas de propriétaire pour le republier :
// il doit rester retrouvable dans la vue d'administration, sinon il est perdu.
// Sa description doit y figurer aussi : la fiche publique répond 404 une fois
// le contenu dépublié, donc l'éditer depuis la liste partirait d'un champ vide
// et écraserait le texte existant.
func TestAdminUnpublishedTrailStaysEditable(t *testing.T) {
	h, adminToken, _, _, pool := newContentTestRouter(t)
	var id string
	if err := pool.QueryRow(context.Background(),
		`SELECT id FROM trails WHERE slug = 'balcon-de-chamonix-101'`).Scan(&id); err != nil {
		t.Fatalf("id : %v", err)
	}

	rec, _ := adminJSON(t, h, http.MethodPatch, "/v1/admin/trails/"+id,
		`{"visibility":"private"}`, adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("dépublication : code = %d", rec.Code)
	}

	// La fiche publique n'est plus lisible, même par un administrateur.
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/trails/balcon-de-chamonix-101", "", adminToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("fiche publique : code = %d, attendu 404", rec.Code)
	}

	_, body := adminJSON(t, h, http.MethodGet, "/v1/admin/trails?visibility=private", "", adminToken)
	list, _ := body["trails"].([]any)
	var found map[string]any
	for _, item := range list {
		if m, ok := item.(map[string]any); ok && m["slug"] == "balcon-de-chamonix-101" {
			found = m
		}
	}
	if found == nil {
		t.Fatalf("le sentier dépublié doit rester listé pour l'admin : %v", slugsOf(body))
	}
	if found["description"] != "Belle boucle familiale." {
		t.Fatalf("description = %v, attendu celle de la fixture", found["description"])
	}
}

func TestAdminListTrailsRequiresAdmin(t *testing.T) {
	h, _, aliceToken, _, _ := newContentTestRouter(t)

	rec, _ := adminJSON(t, h, http.MethodGet, "/v1/admin/trails", "", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonyme : code = %d, attendu 401", rec.Code)
	}
	rec, _ = adminJSON(t, h, http.MethodGet, "/v1/admin/trails", "", aliceToken)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("standard : code = %d, attendu 403", rec.Code)
	}
}
