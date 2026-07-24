package trails

import (
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

// TestTrailVisibilityAndOptionalAuth vérifie, au niveau HTTP, le middleware
// OptionalAuth et le filtrage de visibilité sur la fiche catalogue : une trace
// privée est un 404 pour l'anonyme, le tiers et un token invalide, mais un 200
// pour son propriétaire ; publiée, elle devient lisible de tous.
func TestTrailVisibilityAndOptionalAuth(t *testing.T) {
	store, pool := newTestStore(t)

	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	mine := NewMineHandler(store, nil, failingWaterways{})
	mine.pois = &fakePoiFetcher{}
	enriched := make(chan string, 1)
	mine.enrichDone = func(slug string) { enriched <- slug }

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
		mine.Mount(r, authHandler.RequireAuth)
	})

	alice, err := authSvc.RegisterVerified(t.Context(), "alice@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register alice : %v", err)
	}
	bob, err := authSvc.RegisterVerified(t.Context(), "bob@example.org", "un mot de passe solide", "")
	if err != nil {
		t.Fatalf("Register bob : %v", err)
	}

	// Alice importe une trace (privée par défaut).
	rec, body := adminJSON(t, r, http.MethodPost, "/v1/me/trails", importBody(t, "Trace privée"), alice.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("import : code = %d : %v", rec.Code, body)
	}
	id, _ := body["id"].(string)
	slug, _ := body["slug"].(string)
	if slug == "" {
		t.Fatalf("slug absent de la réponse d'import : %v", body)
	}
	if body["visibility"] != "private" {
		t.Fatalf("visibilité à l'import = %v, attendu private", body["visibility"])
	}
	awaitEnrichment(t, enriched)

	trailURL := "/v1/trails/" + slug

	// Anonyme, token invalide et tiers : 404 (indiscernable d'inexistant).
	for _, tc := range []struct {
		name, token string
	}{
		{"anonyme", ""},
		{"token invalide", "un-token-bidon"},
		{"tiers (bob)", bob.AccessToken},
	} {
		rec, _ := adminJSON(t, r, http.MethodGet, trailURL, "", tc.token)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("fiche privée (%s) : code = %d, attendu 404", tc.name, rec.Code)
		}
	}

	// Propriétaire : 200, avec visibilité et propriétaire renseignés.
	rec, detail := adminJSON(t, r, http.MethodGet, trailURL, "", alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("fiche privée (propriétaire) : code = %d", rec.Code)
	}
	if detail["visibility"] != "private" || detail["ownerId"] == nil {
		t.Fatalf("détail propriétaire inattendu : %v", detail)
	}

	// La garde de visibilité couvre aussi les routes annexes de la trace privée :
	// un tiers (bob) ne peut pas la sauvegarder ni lire ses checkpoints, et ses
	// bivouacs sont masqués pour l'anonyme comme pour le tiers.
	rec, _ = adminJSON(t, r, http.MethodPut, "/v1/me/saved-trails/"+id, "", bob.AccessToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("save d'une trace privée d'autrui : code = %d, attendu 404", rec.Code)
	}
	rec, _ = adminJSON(t, r, http.MethodGet, trailURL+"/checkpoints", "", bob.AccessToken)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("checkpoints d'une trace privée d'autrui : code = %d, attendu 404", rec.Code)
	}
	for _, tc := range []struct{ name, token string }{
		{"anonyme", ""},
		{"tiers (bob)", bob.AccessToken},
	} {
		rec, _ := adminJSON(t, r, http.MethodGet, trailURL+"/bivouac-spots", "", tc.token)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("bivouac-spots d'une trace privée (%s) : code = %d, attendu 404", tc.name, rec.Code)
		}
	}

	// Le propriétaire, lui, sauvegarde sa propre trace privée sans souci.
	rec, _ = adminJSON(t, r, http.MethodPut, "/v1/me/saved-trails/"+id, "", alice.AccessToken)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("save de sa propre trace privée : code = %d, attendu 204", rec.Code)
	}

	// Publication : la trace devient publique et lisible de tous.
	rec, _ = adminJSON(t, r, http.MethodPatch, "/v1/me/trails/"+id, `{"visibility":"public"}`, alice.AccessToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("publication : code = %d", rec.Code)
	}
	rec, pub := adminJSON(t, r, http.MethodGet, trailURL, "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("fiche publiée (anonyme) : code = %d", rec.Code)
	}
	if pub["visibility"] != "public" {
		t.Fatalf("visibilité après publication = %v, attendu public", pub["visibility"])
	}

	// POI d'une trace publiée : lisibles anonymement (fiche complète).
	rec, _ = adminJSON(t, r, http.MethodGet, trailURL+"/pois", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("POI d'une trace publiée (anonyme) : code = %d", rec.Code)
	}
}
