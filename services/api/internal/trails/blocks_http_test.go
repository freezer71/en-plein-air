package trails

import (
	"context"
	"net/http"
	"testing"
)

// containsSlug dit si une réponse de liste de sentiers contient ce slug.
func containsSlug(body map[string]any, slug string) bool {
	list, _ := body["trails"].([]any)
	for _, item := range list {
		if m, ok := item.(map[string]any); ok && m["slug"] == slug {
			return true
		}
	}
	return false
}

// TestBlockAuthorFiltersCatalog : masquer un auteur retire ses contenus du
// catalogue (recherche simple et recherche « autour de moi »), de la fiche et
// des favoris du seul utilisateur qui a demandé le masquage.
func TestBlockAuthorFiltersCatalog(t *testing.T) {
	f := newUGCFixture(t)

	// Identifiant d'Alice, tel qu'exposé par la fiche du sentier publié.
	rec, detail := adminJSON(t, f.router, http.MethodGet, "/v1/trails/"+f.slug, "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("fiche publiée : code = %d", rec.Code)
	}
	aliceID, _ := detail["ownerId"].(string)
	if aliceID == "" {
		t.Fatalf("ownerId absent de la fiche : %v", detail)
	}

	// Bob sauvegarde la trace d'Alice avant de la masquer.
	if rec, _ := adminJSON(t, f.router, http.MethodPut, "/v1/me/saved-trails/"+f.trailID, "", f.bob); rec.Code != http.StatusNoContent {
		t.Fatalf("sauvegarde : code = %d", rec.Code)
	}

	// État initial : la trace est visible partout pour Bob.
	_, body := adminJSON(t, f.router, http.MethodGet, "/v1/trails?limit=100", "", f.bob)
	if !containsSlug(body, f.slug) {
		t.Fatal("avant masquage, le catalogue doit contenir la trace d'Alice")
	}
	// Le Summary du catalogue expose ownerId : c'est ce qui permet au client de
	// filtrer ses listes en cache hors ligne.
	list, _ := body["trails"].([]any)
	var sawOwner bool
	for _, item := range list {
		if m, ok := item.(map[string]any); ok && m["slug"] == f.slug && m["ownerId"] == aliceID {
			sawOwner = true
		}
	}
	if !sawOwner {
		t.Fatal("ownerId doit figurer dans les résumés du catalogue")
	}

	// Masquage (PUT idempotent).
	for i := 0; i < 2; i++ {
		if rec, _ := adminJSON(t, f.router, http.MethodPut, "/v1/me/blocked-authors/"+aliceID, "", f.bob); rec.Code != http.StatusNoContent {
			t.Fatalf("masquage (essai %d) : code = %d, attendu 204", i+1, rec.Code)
		}
	}

	// Pour Bob : catalogue simple, catalogue « near », fiche et favoris filtrés.
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/trails?limit=100", "", f.bob)
	if containsSlug(body, f.slug) || containsSlug(body, f.publicSlug2) {
		t.Fatal("après masquage, aucune trace d'Alice ne doit apparaître dans le catalogue")
	}
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/trails?near=45.92,6.87&limit=100", "", f.bob)
	if containsSlug(body, f.slug) {
		t.Fatal("le filtre doit s'appliquer aussi à la recherche « autour de moi »")
	}
	if rec, _ := adminJSON(t, f.router, http.MethodGet, "/v1/trails/"+f.slug, "", f.bob); rec.Code != http.StatusNotFound {
		t.Fatalf("fiche d'un auteur masqué : code = %d, attendu 404", rec.Code)
	}
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/me/saved-trails", "", f.bob)
	if containsSlug(body, f.slug) {
		t.Fatal("les favoris doivent aussi être filtrés")
	}

	// Les autres lecteurs ne sont pas affectés.
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/trails?limit=100", "", "")
	if !containsSlug(body, f.slug) {
		t.Fatal("l'anonyme doit continuer à voir la trace")
	}
	if rec, _ := adminJSON(t, f.router, http.MethodGet, "/v1/trails/"+f.slug, "", f.alice); rec.Code != http.StatusOK {
		t.Fatalf("Alice doit continuer à voir sa propre trace : code = %d", rec.Code)
	}

	// La liste des auteurs masqués alimente l'écran « Mon compte ».
	rec, blocked := adminJSON(t, f.router, http.MethodGet, "/v1/me/blocked-authors", "", f.bob)
	if rec.Code != http.StatusOK {
		t.Fatalf("liste des masqués : code = %d", rec.Code)
	}
	authors, _ := blocked["authors"].([]any)
	if len(authors) != 1 {
		t.Fatalf("auteurs masqués = %d, attendu 1 : %v", len(authors), blocked)
	}

	// Démasquage : tout réapparaît.
	if rec, _ := adminJSON(t, f.router, http.MethodDelete, "/v1/me/blocked-authors/"+aliceID, "", f.bob); rec.Code != http.StatusNoContent {
		t.Fatalf("démasquage : code = %d, attendu 204", rec.Code)
	}
	_, body = adminJSON(t, f.router, http.MethodGet, "/v1/trails?limit=100", "", f.bob)
	if !containsSlug(body, f.slug) {
		t.Fatal("après démasquage, la trace doit réapparaître")
	}
	if rec, _ := adminJSON(t, f.router, http.MethodGet, "/v1/trails/"+f.slug, "", f.bob); rec.Code != http.StatusOK {
		t.Fatalf("fiche après démasquage : code = %d, attendu 200", rec.Code)
	}
}

// TestBlockEndpointsContract : garde d'authentification, refus du masquage de
// soi-même, et identifiants inconnus.
func TestBlockEndpointsContract(t *testing.T) {
	f := newUGCFixture(t)

	var bobID string
	if err := f.pool.QueryRow(context.Background(),
		`SELECT id FROM users WHERE email='bob@example.org'`).Scan(&bobID); err != nil {
		t.Fatalf("id de bob : %v", err)
	}

	// Anonyme → 401 sur les trois routes.
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/v1/me/blocked-authors"},
		{http.MethodPut, "/v1/me/blocked-authors/" + bobID},
		{http.MethodDelete, "/v1/me/blocked-authors/" + bobID},
	} {
		if rec, _ := adminJSON(t, f.router, tc.method, tc.path, "", ""); rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s (anonyme) : code = %d, attendu 401", tc.method, tc.path, rec.Code)
		}
	}

	// Se masquer soi-même n'a pas de sens : ses propres traces disparaîtraient.
	rec, body := adminJSON(t, f.router, http.MethodPut, "/v1/me/blocked-authors/"+bobID, "", f.bob)
	if rec.Code != http.StatusBadRequest || body["code"] != "cannot_block_self" {
		t.Fatalf("auto-masquage : code = %d / %v, attendu 400 / cannot_block_self", rec.Code, body["code"])
	}

	// Utilisateur inexistant (uuid valide) et uuid malformé → 404.
	for _, id := range []string{"00000000-0000-0000-0000-000000000000", "pas-un-uuid"} {
		if rec, _ := adminJSON(t, f.router, http.MethodPut, "/v1/me/blocked-authors/"+id, "", f.bob); rec.Code != http.StatusNotFound {
			t.Fatalf("masquage de « %s » : code = %d, attendu 404", id, rec.Code)
		}
	}

	// Le démasquage est idempotent, y compris sur un identifiant jamais masqué.
	if rec, _ := adminJSON(t, f.router, http.MethodDelete,
		"/v1/me/blocked-authors/00000000-0000-0000-0000-000000000000", "", f.bob); rec.Code != http.StatusNoContent {
		t.Fatalf("démasquage d'un non-masqué : code = %d, attendu 204", rec.Code)
	}
}
