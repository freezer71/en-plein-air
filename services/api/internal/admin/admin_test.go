package admin

import (
	"context"
	"database/sql"
	"encoding/json"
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

// Jeu de contenus : deux sentiers de catalogue, une trace publiée et une trace
// privée (rattachées plus bas à un compte), un sentier supprimé qui ne doit
// jamais être compté.
const fixturesSQL = `
INSERT INTO trails (osm_relation_id, slug, name, geom, geom_simplified,
	length_m, ascent_m, duration_est_min, effort_level, elevation_profile,
	visibility, deleted_at, enrichment_status)
VALUES
 (201, 'catalogue-un-201', 'Catalogue un',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.925))', 4326),
  2500, 300, 90, 1, '[[0,1000],[2500,1300]]', 'public', NULL, 'done'),
 (202, 'catalogue-deux-202', 'Catalogue deux',
  ST_GeomFromText('MULTILINESTRING((6.65 46.05,6.66 46.06))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.65 46.05,6.66 46.06))', 4326),
  14000, 1200, 420, 4, '[[0,1400],[14000,1400]]', 'public', NULL, 'failed'),
 (203, 'catalogue-supprime-203', 'Catalogue supprimé',
  ST_GeomFromText('MULTILINESTRING((6.60 46.00,6.61 46.01))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.60 46.00,6.61 46.01))', 4326),
  1000, 100, 30, 1, '[[0,900],[1000,1000]]', 'public', now(), 'done')
`

// newTestEnv prépare la base, monte les routes admin et renvoie deux jetons :
// celui d'un administrateur et celui d'un utilisateur standard.
func newTestEnv(t *testing.T) (http.Handler, *pgxpool.Pool, *auth.Service, string, string) {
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

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(NewPgStore(pool), authSvc).
			Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	adminPair, err := authSvc.RegisterVerified(ctx, "admin@example.org", "un mot de passe solide", "Adèle Admin")
	if err != nil {
		t.Fatalf("Register admin : %v", err)
	}
	if _, err := pool.Exec(ctx,
		`UPDATE users SET role='admin' WHERE email='admin@example.org'`); err != nil {
		t.Fatalf("promotion : %v", err)
	}
	userPair, err := authSvc.RegisterVerified(ctx, "marie@example.org", "un mot de passe solide", "Marie Dupont")
	if err != nil {
		t.Fatalf("Register user : %v", err)
	}
	return r, pool, authSvc, adminPair.AccessToken, userPair.AccessToken
}

func do(t *testing.T, h http.Handler, method, path, body, bearer string) (*httptest.ResponseRecorder, map[string]any) {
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

// userID lit l'identifiant d'un compte par son email.
func userID(t *testing.T, pool *pgxpool.Pool, email string) string {
	t.Helper()
	var id string
	if err := pool.QueryRow(context.Background(),
		`SELECT id FROM users WHERE email = $1`, email).Scan(&id); err != nil {
		t.Fatalf("id de %s : %v", email, err)
	}
	return id
}

func nested(t *testing.T, body map[string]any, section, key string) float64 {
	t.Helper()
	group, ok := body[section].(map[string]any)
	if !ok {
		t.Fatalf("section %q absente : %v", section, body)
	}
	v, ok := group[key].(float64)
	if !ok {
		t.Fatalf("%s.%s absent : %v", section, key, group)
	}
	return v
}

// --- Tableau de bord ---

func TestAdminStatsCounts(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	ctx := context.Background()
	marie := userID(t, pool, "marie@example.org")

	// Une trace publiée et une trace privée pour Marie.
	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, geom, geom_simplified, length_m,
			elevation_profile, owner_id, visibility)
		VALUES
		 ('trace-publiee', 'Trace publiée',
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  1500, '[[0,1000],[1500,1100]]', $1, 'public'),
		 ('trace-privee', 'Trace privée',
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  1200, '[[0,1000],[1200,1050]]', $1, 'private')`, marie); err != nil {
		t.Fatalf("traces : %v", err)
	}
	// Deux signalements : un ouvert, un déjà traité (hors compteur).
	if _, err := pool.Exec(ctx, `
		INSERT INTO trail_reports (trail_id, reporter_key, reason, comment, status)
		SELECT id, 'test-ouvert', 'spam', '', 'open' FROM trails WHERE slug = 'catalogue-un-201'
		UNION ALL
		SELECT id, 'test-clos', 'danger', '', 'resolved' FROM trails WHERE slug = 'catalogue-un-201'`,
	); err != nil {
		t.Fatalf("signalements : %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO trips (user_id, trail_id, days, party_size)
		SELECT $1, id, 2, 2 FROM trails WHERE slug = 'catalogue-un-201'`, marie); err != nil {
		t.Fatalf("trip : %v", err)
	}

	rec, body := do(t, h, http.MethodGet, "/v1/admin/stats", "", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %v", rec.Code, body)
	}

	// Le sentier supprimé n'est compté nulle part, la trace privée n'est pas
	// comptée comme publiée, le signalement clos sort de la file.
	if got := nested(t, body, "trails", "catalogue"); got != 2 {
		t.Fatalf("trails.catalogue = %v, attendu 2 (le sentier supprimé est exclu)", got)
	}
	if got := nested(t, body, "trails", "userPublished"); got != 1 {
		t.Fatalf("trails.userPublished = %v, attendu 1", got)
	}
	if got := nested(t, body, "trails", "userPrivate"); got != 1 {
		t.Fatalf("trails.userPrivate = %v, attendu 1", got)
	}
	if got := nested(t, body, "trails", "enrichmentFailed"); got != 1 {
		t.Fatalf("trails.enrichmentFailed = %v, attendu 1", got)
	}
	if got := nested(t, body, "users", "total"); got != 2 {
		t.Fatalf("users.total = %v, attendu 2", got)
	}
	if got := nested(t, body, "users", "verified"); got != 2 {
		t.Fatalf("users.verified = %v, attendu 2", got)
	}
	if got := nested(t, body, "users", "admins"); got != 1 {
		t.Fatalf("users.admins = %v, attendu 1", got)
	}
	if got := nested(t, body, "users", "signups30d"); got != 2 {
		t.Fatalf("users.signups30d = %v, attendu 2", got)
	}
	if got := nested(t, body, "reports", "open"); got != 1 {
		t.Fatalf("reports.open = %v, attendu 1 (le signalement clos est exclu)", got)
	}
	if got := nested(t, body, "trips", "total"); got != 1 {
		t.Fatalf("trips.total = %v, attendu 1", got)
	}
	if _, ok := body["generatedAt"].(string); !ok {
		t.Fatalf("generatedAt absent : %v", body)
	}
}

// --- Comptes ---

func TestAdminListUsersOrderAndPagination(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	// Un troisième compte, le plus récent : il doit sortir en tête.
	if _, err := pool.Exec(context.Background(),
		`INSERT INTO users (email, display_name, email_verified)
		 VALUES ('zoe@example.org', 'Zoé Tardive', true)`); err != nil {
		t.Fatalf("compte : %v", err)
	}

	rec, body := do(t, h, http.MethodGet, "/v1/admin/users?limit=2", "", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %v", rec.Code, body)
	}
	list, _ := body["users"].([]any)
	if len(list) != 2 {
		t.Fatalf("len = %d, attendu 2", len(list))
	}
	first, _ := list[0].(map[string]any)
	if first["email"] != "zoe@example.org" {
		t.Fatalf("premier = %v, attendu le compte le plus récent", first["email"])
	}
	next, ok := body["nextOffset"].(float64)
	if !ok || next != 2 {
		t.Fatalf("nextOffset = %v, attendu 2 (page pleine)", body["nextOffset"])
	}

	// Page suivante : un seul compte restant, donc plus de nextOffset.
	rec, body = do(t, h, http.MethodGet, "/v1/admin/users?limit=2&offset=2", "", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("page 2 : code = %d", rec.Code)
	}
	list, _ = body["users"].([]any)
	if len(list) != 1 {
		t.Fatalf("page 2 : len = %d, attendu 1", len(list))
	}
	if body["nextOffset"] != nil {
		t.Fatalf("nextOffset = %v, attendu null en fin de liste", body["nextOffset"])
	}
}

func TestAdminListUsersSearch(t *testing.T) {
	h, _, _, adminToken, _ := newTestEnv(t)

	for _, tc := range []struct {
		name, query string
		want        int
	}{
		{"par email", "marie", 1},
		{"par nom, casse mixte", "DuPo", 1},
		{"sans résultat", "zzz", 0},
	} {
		rec, body := do(t, h, http.MethodGet, "/v1/admin/users?q="+tc.query, "", adminToken)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s : code = %d", tc.name, rec.Code)
		}
		list, ok := body["users"].([]any)
		if !ok {
			t.Fatalf("%s : users doit être une liste, jamais null : %v", tc.name, body)
		}
		if len(list) != tc.want {
			t.Fatalf("%s : len = %d, attendu %d", tc.name, len(list), tc.want)
		}
	}
}

func TestAdminListUsersCounters(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	ctx := context.Background()
	marie := userID(t, pool, "marie@example.org")

	// Deux traces (dont une publiée) plus une supprimée qui ne doit pas compter.
	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, geom, geom_simplified, length_m,
			elevation_profile, owner_id, visibility, deleted_at)
		VALUES
		 ('m-publiee', 'M publiée',
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  1500, '[[0,1000],[1500,1100]]', $1, 'public', NULL),
		 ('m-privee', 'M privée',
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  1200, '[[0,1000],[1200,1050]]', $1, 'private', NULL),
		 ('m-supprimee', 'M supprimée',
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  900, '[[0,1000],[900,1010]]', $1, 'public', now())`, marie); err != nil {
		t.Fatalf("traces : %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO trips (user_id, trail_id, days, party_size)
		SELECT $1, id, 3, 2 FROM trails WHERE slug = 'catalogue-un-201'`, marie); err != nil {
		t.Fatalf("trip : %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO trail_reports (trail_id, reporter_id, reporter_key, reason, comment)
		SELECT id, $1::uuid, 'u:' || $1, 'spam', '' FROM trails WHERE slug = 'catalogue-deux-202'`,
		marie); err != nil {
		t.Fatalf("signalement : %v", err)
	}

	_, body := do(t, h, http.MethodGet, "/v1/admin/users?q=marie", "", adminToken)
	list, _ := body["users"].([]any)
	if len(list) != 1 {
		t.Fatalf("len = %d, attendu 1", len(list))
	}
	u, _ := list[0].(map[string]any)
	for _, tc := range []struct {
		key  string
		want float64
	}{
		{"trailsCount", 2},
		{"publishedTrailsCount", 1},
		{"tripsCount", 1},
		{"reportsCount", 1},
	} {
		if got, _ := u[tc.key].(float64); got != tc.want {
			t.Fatalf("%s = %v, attendu %v", tc.key, u[tc.key], tc.want)
		}
	}
}

func TestAdminListUsersRejectsBadPaging(t *testing.T) {
	h, _, _, adminToken, _ := newTestEnv(t)

	for _, tc := range []struct{ query, code string }{
		{"limit=abc", "invalid_limit"},
		{"limit=0", "invalid_limit"},
		{"offset=-1", "invalid_offset"},
	} {
		rec, body := do(t, h, http.MethodGet, "/v1/admin/users?"+tc.query, "", adminToken)
		if rec.Code != http.StatusBadRequest || body["code"] != tc.code {
			t.Fatalf("%s : code = %d / %v, attendu 400 / %s", tc.query, rec.Code, body["code"], tc.code)
		}
	}

	// Une limite excessive est bornée en silence, pas rejetée.
	rec, _ := do(t, h, http.MethodGet, "/v1/admin/users?limit=500", "", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("limit=500 : code = %d, attendu 200 (borné à %d)", rec.Code, usersLimitMax)
	}
}

func TestAdminGetUser(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	marie := userID(t, pool, "marie@example.org")

	rec, body := do(t, h, http.MethodGet, "/v1/admin/users/"+marie, "", adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %v", rec.Code, body)
	}
	if body["email"] != "marie@example.org" || body["role"] != "user" {
		t.Fatalf("compte inattendu : %v", body)
	}
	if body["hasPassword"] != true {
		t.Fatalf("hasPassword = %v, attendu true", body["hasPassword"])
	}
	providers, ok := body["oauthProviders"].([]any)
	if !ok || len(providers) != 0 {
		t.Fatalf("oauthProviders = %v, attendu une liste vide", body["oauthProviders"])
	}

	// Inconnu → 404 ; identifiant malformé → 404 aussi, jamais 500.
	rec, _ = do(t, h, http.MethodGet,
		"/v1/admin/users/00000000-0000-0000-0000-000000000000", "", adminToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("uuid inconnu : code = %d, attendu 404", rec.Code)
	}
	rec, _ = do(t, h, http.MethodGet, "/v1/admin/users/pas-un-uuid", "", adminToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("uuid malformé : code = %d, attendu 404", rec.Code)
	}
}

func TestAdminUpdateUserRole(t *testing.T) {
	h, pool, authSvc, adminToken, userToken := newTestEnv(t)
	marie := userID(t, pool, "marie@example.org")

	// Avant promotion, Marie est refusée sur les routes d'administration.
	rec, _ := do(t, h, http.MethodGet, "/v1/admin/stats", "", userToken)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("avant promotion : code = %d, attendu 403", rec.Code)
	}

	rec, body := do(t, h, http.MethodPatch, "/v1/admin/users/"+marie, `{"role":"admin"}`, adminToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("promotion : code = %d : %v", rec.Code, body)
	}
	if body["role"] != "admin" {
		t.Fatalf("role = %v, attendu admin", body["role"])
	}

	// Avec le MÊME jeton qu'avant : le rôle est relu en base à chaque requête,
	// aucune reconnexion n'est nécessaire.
	rec, _ = do(t, h, http.MethodGet, "/v1/admin/stats", "", userToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("après promotion : code = %d, attendu 200 sans réémission de jeton", rec.Code)
	}

	// Rétrogradation par l'autre administrateur.
	rec, body = do(t, h, http.MethodPatch, "/v1/admin/users/"+marie, `{"role":"user"}`, adminToken)
	if rec.Code != http.StatusOK || body["role"] != "user" {
		t.Fatalf("rétrogradation : code = %d / %v", rec.Code, body["role"])
	}
	if u, err := authSvc.User(context.Background(), marie); err != nil || u.Role != "user" {
		t.Fatalf("rôle en base = %v (err %v), attendu user", u.Role, err)
	}

	// Corps invalides.
	rec, body = do(t, h, http.MethodPatch, "/v1/admin/users/"+marie, `{"role":"root"}`, adminToken)
	if rec.Code != http.StatusBadRequest || body["code"] != "invalid_role" {
		t.Fatalf("rôle inconnu : code = %d / %v", rec.Code, body["code"])
	}
	rec, body = do(t, h, http.MethodPatch, "/v1/admin/users/"+marie, `{`, adminToken)
	if rec.Code != http.StatusBadRequest || body["code"] != "malformed_json" {
		t.Fatalf("JSON illisible : code = %d / %v", rec.Code, body["code"])
	}
}

func TestAdminCannotDemoteSelf(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	adminID := userID(t, pool, "admin@example.org")

	rec, body := do(t, h, http.MethodPatch, "/v1/admin/users/"+adminID, `{"role":"user"}`, adminToken)
	if rec.Code != http.StatusConflict || body["code"] != "self_demotion" {
		t.Fatalf("auto-rétrogradation : code = %d / %v, attendu 409 / self_demotion", rec.Code, body["code"])
	}

	var role string
	if err := pool.QueryRow(context.Background(),
		`SELECT role FROM users WHERE id = $1`, adminID).Scan(&role); err != nil {
		t.Fatalf("relecture : %v", err)
	}
	if role != "admin" {
		t.Fatalf("rôle = %s, attendu admin (inchangé)", role)
	}
}

// La garde du dernier administrateur est inatteignable par HTTP (l'acteur ne
// peut pas se rétrograder lui-même) : on la vérifie au niveau du store.
func TestSetRoleRefusesLastAdmin(t *testing.T) {
	_, pool, _, _, _ := newTestEnv(t)
	store := NewPgStore(pool)
	adminID := userID(t, pool, "admin@example.org")

	if err := store.SetRole(context.Background(), adminID, "user"); err == nil ||
		!strings.Contains(err.Error(), ErrLastAdmin.Error()) {
		t.Fatalf("SetRole = %v, attendu ErrLastAdmin", err)
	}
	var role string
	if err := pool.QueryRow(context.Background(),
		`SELECT role FROM users WHERE id = $1`, adminID).Scan(&role); err != nil {
		t.Fatalf("relecture : %v", err)
	}
	if role != "admin" {
		t.Fatalf("rôle = %s, attendu admin (inchangé)", role)
	}
}

func TestAdminDeleteUserCascades(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	ctx := context.Background()
	marie := userID(t, pool, "marie@example.org")

	if _, err := pool.Exec(ctx, `
		INSERT INTO trails (slug, name, geom, geom_simplified, length_m,
			elevation_profile, owner_id, visibility)
		VALUES ('trace-de-marie', 'Trace de Marie',
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.88 45.93))', 4326),
		  1500, '[[0,1000],[1500,1100]]', $1, 'public')`, marie); err != nil {
		t.Fatalf("trace : %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO trips (user_id, trail_id, days, party_size)
		SELECT $1, id, 2, 2 FROM trails WHERE slug = 'catalogue-un-201'`, marie); err != nil {
		t.Fatalf("trip : %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO saved_trails (user_id, trail_id)
		SELECT $1, id FROM trails WHERE slug = 'catalogue-un-201'`, marie); err != nil {
		t.Fatalf("favori : %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO trail_reports (trail_id, reporter_id, reporter_key, reason, comment)
		SELECT id, $1::uuid, 'u:' || $1, 'spam', '' FROM trails WHERE slug = 'catalogue-deux-202'`,
		marie); err != nil {
		t.Fatalf("signalement : %v", err)
	}

	rec, body := do(t, h, http.MethodDelete, "/v1/admin/users/"+marie, "", adminToken)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("code = %d : %v", rec.Code, body)
	}

	// Le compte et ses contenus disparaissent physiquement (cascade) —
	// contrairement à la suppression d'un sentier, qui n'est qu'un soft-delete.
	for _, tc := range []struct {
		name, query string
	}{
		{"compte", `SELECT count(*) FROM users WHERE id = $1`},
		{"traces", `SELECT count(*) FROM trails WHERE owner_id = $1`},
		{"sorties", `SELECT count(*) FROM trips WHERE user_id = $1`},
		{"favoris", `SELECT count(*) FROM saved_trails WHERE user_id = $1`},
		{"sessions", `SELECT count(*) FROM refresh_tokens WHERE user_id = $1`},
	} {
		var n int
		if err := pool.QueryRow(ctx, tc.query, marie).Scan(&n); err != nil {
			t.Fatalf("%s : %v", tc.name, err)
		}
		if n != 0 {
			t.Fatalf("%s : %d ligne(s) restante(s), attendu 0", tc.name, n)
		}
	}

	// Le signalement émis survit, détaché de son auteur : la file de
	// modération reste exploitable.
	var reports, orphelins int
	if err := pool.QueryRow(ctx,
		`SELECT count(*), count(*) FILTER (WHERE reporter_id IS NULL) FROM trail_reports`,
	).Scan(&reports, &orphelins); err != nil {
		t.Fatalf("signalements : %v", err)
	}
	if reports != 1 || orphelins != 1 {
		t.Fatalf("signalements = %d dont %d détachés, attendu 1 et 1", reports, orphelins)
	}

	// Deuxième suppression → 404.
	rec, _ = do(t, h, http.MethodDelete, "/v1/admin/users/"+marie, "", adminToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("suppression répétée : code = %d, attendu 404", rec.Code)
	}
}

func TestAdminCannotDeleteSelf(t *testing.T) {
	h, pool, _, adminToken, _ := newTestEnv(t)
	adminID := userID(t, pool, "admin@example.org")

	rec, body := do(t, h, http.MethodDelete, "/v1/admin/users/"+adminID, "", adminToken)
	if rec.Code != http.StatusConflict || body["code"] != "self_deletion" {
		t.Fatalf("auto-suppression : code = %d / %v, attendu 409 / self_deletion", rec.Code, body["code"])
	}
	var n int
	if err := pool.QueryRow(context.Background(),
		`SELECT count(*) FROM users WHERE id = $1`, adminID).Scan(&n); err != nil {
		t.Fatalf("relecture : %v", err)
	}
	if n != 1 {
		t.Fatal("le compte administrateur ne doit pas avoir été supprimé")
	}
}

func TestAdminRoutesRequireAdmin(t *testing.T) {
	h, pool, _, _, userToken := newTestEnv(t)
	marie := userID(t, pool, "marie@example.org")

	for _, tc := range []struct{ method, path, body string }{
		{http.MethodGet, "/v1/admin/stats", ""},
		{http.MethodGet, "/v1/admin/users", ""},
		{http.MethodGet, "/v1/admin/users/" + marie, ""},
		{http.MethodPatch, "/v1/admin/users/" + marie, `{"role":"admin"}`},
		{http.MethodDelete, "/v1/admin/users/" + marie, ""},
	} {
		rec, _ := do(t, h, tc.method, tc.path, tc.body, "")
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("anonyme %s %s : code = %d, attendu 401", tc.method, tc.path, rec.Code)
		}
		rec, _ = do(t, h, tc.method, tc.path, tc.body, userToken)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("standard %s %s : code = %d, attendu 403", tc.method, tc.path, rec.Code)
		}
	}
}
