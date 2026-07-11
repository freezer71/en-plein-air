package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMeIncludesRole(t *testing.T) {
	h := newTestRouter()
	_, reg := doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	access, _ := reg["accessToken"].(string)

	_, body := doJSON(t, h, http.MethodGet, "/v1/me", "", access)
	if body["role"] != "user" {
		t.Fatalf("role = %v, attendu \"user\" par défaut", body["role"])
	}
}

func TestRequireAdminRejectsNonAdmin(t *testing.T) {
	svc, store := newTestService()
	handler := NewHandler(svc)

	r := chi.NewRouter()
	r.Group(func(r chi.Router) {
		r.Use(handler.RequireAuth, handler.RequireAdmin)
		r.Get("/v1/admin/ping", func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
		})
	})

	ctx := context.Background()
	pair, err := svc.Register(ctx, "marie@example.org", validPassword, "")
	if err != nil {
		t.Fatalf("Register : %v", err)
	}

	// Utilisateur standard → 403.
	req := httptest.NewRequest(http.MethodGet, "/v1/admin/ping", nil)
	req.Header.Set("Authorization", "Bearer "+pair.AccessToken)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("standard : code = %d, attendu 403", rec.Code)
	}

	// Promu admin → 200.
	for id, u := range store.users {
		u.Role = "admin"
		store.users[id] = u
	}
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("admin : code = %d, attendu 200", rec.Code)
	}

	// Sans token → 401.
	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/admin/ping", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("anonyme : code = %d, attendu 401", rec.Code)
	}
}

func TestPgStoreRolesRoundtrip(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL absente : test d'intégration skippé")
	}
	store := newTestPgStore(t)
	ctx := context.Background()

	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "h", "")
	if err != nil {
		t.Fatalf("création : %v", err)
	}
	if u.Role != "user" {
		t.Fatalf("rôle par défaut = %q, attendu user", u.Role)
	}

	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatalf("pool : %v", err)
	}
	defer pool.Close()
	if _, err := pool.Exec(ctx, `UPDATE users SET role = 'admin' WHERE id = $1`, u.ID); err != nil {
		t.Fatalf("promotion : %v", err)
	}

	promoted, err := store.UserByID(ctx, u.ID)
	if err != nil || promoted.Role != "admin" {
		t.Fatalf("relecture : %+v, %v — rôle admin attendu", promoted, err)
	}
}

// Vérifie que /me sérialise bien le rôle depuis le vrai routeur (JSON brut).
func TestMeJSONShape(t *testing.T) {
	h := newTestRouter()
	_, reg := doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	access, _ := reg["accessToken"].(string)

	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	req.Header.Set("Authorization", "Bearer "+access)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	for _, key := range []string{"id", "email", "displayName", "role"} {
		if _, ok := body[key]; !ok {
			t.Fatalf("clé %q absente : %v", key, body)
		}
	}
}
