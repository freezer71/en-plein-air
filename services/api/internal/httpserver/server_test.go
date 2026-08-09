package httpserver

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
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

// Hors dev, seule l'allowlist EPA_CORS_ORIGINS est autorisée : localhost, qui
// n'est accepté qu'en dev, doit être refusé.
func TestCORSProdUsesAllowlistAndRejectsLocalhost(t *testing.T) {
	srv := New(config.Config{Env: "prod", CORSOrigins: []string{"https://enpleinair.fr"}}, nil, nil)

	// Origine de l'allowlist : autorisée.
	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "https://enpleinair.fr")
	rec := httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "https://enpleinair.fr" {
		t.Fatalf("origine allowlist : Allow-Origin = %q, attendu https://enpleinair.fr", got)
	}
	// Vary: Origin toujours présent, même en prod.
	if got := rec.Header().Get("Vary"); got != "Origin" {
		t.Fatalf("Vary = %q, attendu Origin", got)
	}

	// localhost n'est PAS accepté hors dev.
	req = httptest.NewRequest(http.MethodGet, "/health", nil)
	req.Header.Set("Origin", "http://localhost:3100")
	rec = httptest.NewRecorder()
	srv.ServeHTTP(rec, req)
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("localhost autorisé hors dev : %q", got)
	}
	if got := rec.Header().Get("Vary"); got != "Origin" {
		t.Fatalf("Vary = %q pour origine refusée, attendu Origin", got)
	}
}

// Garde-fou : les query strings portent des données personnelles (position
// GPS, texte de recherche). Elles ne doivent jamais atterrir dans les journaux
// — c'est ce qui permet de ne pas déclarer la localisation comme collectée.
func TestLoggerNeJournalisePasLaQueryString(t *testing.T) {
	var buf bytes.Buffer
	ancien := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(ancien) })

	srv := New(config.Config{Env: "dev"}, nil, nil)

	// Route montée (400 immédiat, sans appel amont) : le motif chi est résolu.
	req := httptest.NewRequest(http.MethodGet, "/v1/geocode?limit=3&near=45.923712,6.869433", nil)
	srv.ServeHTTP(httptest.NewRecorder(), req)
	// Route non montée sans base : chi retombe sur le motif fourre-tout du
	// sous-routeur (« /v1/* »), ce qui masque le chemin appelé — tant mieux.
	req = httptest.NewRequest(http.MethodGet, "/v1/trails?near=45.923712,6.869433&q=chamonix", nil)
	srv.ServeHTTP(httptest.NewRecorder(), req)

	journal := buf.String()
	for _, interdit := range []string{"45.923712", "6.869433", "chamonix", "near=", "q=", "limit="} {
		if strings.Contains(journal, interdit) {
			t.Fatalf("le journal contient %q :\n%s", interdit, journal)
		}
	}
	// Le motif de route, lui, doit bien être là : c'est l'information utile à
	// l'exploitation, et la seule.
	if !strings.Contains(journal, `"chemin":"/v1/geocode"`) {
		t.Fatalf("le journal ne contient pas le motif de route :\n%s", journal)
	}
}

// Le healthcheck Railway tape /health en continu : le journaliser en succès
// noierait les lignes utiles.
func TestLoggerIgnoreLeHealthcheck(t *testing.T) {
	var buf bytes.Buffer
	ancien := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	t.Cleanup(func() { slog.SetDefault(ancien) })

	srv := New(config.Config{Env: "dev", Port: "8080"}, nil, nil)
	srv.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/health", nil))

	if strings.Contains(buf.String(), "/health") {
		t.Fatalf("le healthcheck est journalisé :\n%s", buf.String())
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
