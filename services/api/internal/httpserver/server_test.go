package httpserver

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"enpleinair/api/internal/config"
)

func TestHealth(t *testing.T) {
	srv := New(config.Config{Env: "dev", Port: "8080"}, nil, nil)

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d, attendu 200", rec.Code)
	}
	var body struct {
		Status string `json:"status"`
		Env    string `json:"env"`
		DB     string `json:"db"`
	}
	if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
		t.Fatalf("décodage JSON : %v", err)
	}
	if body.Status != "ok" || body.Env != "dev" || body.DB != "not_configured" {
		t.Fatalf("réponse inattendue : %+v", body)
	}
}

func TestCORSAllowsLocalhostOrigins(t *testing.T) {
	srv := New(config.Config{Env: "dev"}, nil, nil)

	// Préflight : le navigateur du site web doit être autorisé.
	req := httptest.NewRequest(http.MethodOptions, "/v1/trails", nil)
	req.Header.Set("Origin", "http://localhost:3100")
	req.Header.Set("Access-Control-Request-Method", "GET")
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("préflight : code = %d, attendu 204", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:3100" {
		t.Fatalf("Allow-Origin = %q", got)
	}
	if got := rec.Header().Get("Access-Control-Allow-Headers"); got == "" {
		t.Fatal("Allow-Headers absent")
	}

	// Requête simple : l'en-tête doit aussi être présent.
	req = httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "http://localhost:3100")
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:3100" {
		t.Fatalf("GET Allow-Origin = %q", got)
	}

	// Une origine inconnue n'est pas autorisée.
	req = httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "https://attaquant.example")
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("origine inconnue autorisée : %q", got)
	}
}

func TestUnknownRouteIs404(t *testing.T) {
	srv := New(config.Config{Env: "dev"}, nil, nil)

	req := httptest.NewRequest(http.MethodGet, "/nope", nil)
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("code = %d, attendu 404", rec.Code)
	}
}
