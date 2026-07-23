package auth

import (
	"net/http"
	"testing"
)

func TestUpdateMeChangesDisplayName(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	access, _ := reg["accessToken"].(string)

	rec, body := doJSON(t, h, http.MethodPatch, "/v1/me",
		`{"displayName":"Marie des Cimes"}`, access)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d ; corps : %v", rec.Code, body)
	}
	if body["displayName"] != "Marie des Cimes" {
		t.Fatalf("displayName non mis à jour : %v", body)
	}
	// La modification est reflétée dans GET /me.
	_, me := doJSON(t, h, http.MethodGet, "/v1/me", "", access)
	if me["displayName"] != "Marie des Cimes" {
		t.Fatalf("GET /me ne reflète pas la modification : %v", me)
	}
}

func TestUpdateMeRequiresAuth(t *testing.T) {
	h, _ := newTestRouter()
	rec, _ := doJSON(t, h, http.MethodPatch, "/v1/me", `{"displayName":"X"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans bearer : code = %d, attendu 401", rec.Code)
	}
}

func TestChangePasswordRevokesOldSessionsAndReturnsNewPair(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	access, _ := reg["accessToken"].(string)
	oldRefresh, _ := reg["refreshToken"].(string)

	rec, body := doJSON(t, h, http.MethodPut, "/v1/me/password",
		`{"currentPassword":"un mot de passe solide","newPassword":"un nouveau mot de passe solide"}`, access)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d ; corps : %v", rec.Code, body)
	}
	newRefresh, _ := body["refreshToken"].(string)
	if newRefresh == "" {
		t.Fatalf("nouvelle paire de tokens attendue : %v", body)
	}
	// L'ancien refresh token est révoqué (autres sessions déconnectées).
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/refresh",
		`{"refreshToken":"`+oldRefresh+`"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("ancien refresh : code = %d, attendu 401 (révoqué)", rec.Code)
	}
	// La nouvelle paire fonctionne.
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/refresh",
		`{"refreshToken":"`+newRefresh+`"}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("nouveau refresh : code = %d, attendu 200", rec.Code)
	}
	// Connexion avec le nouveau mot de passe.
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/login",
		`{"email":"marie@example.org","password":"un nouveau mot de passe solide"}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("login nouveau mdp : code = %d, attendu 200", rec.Code)
	}
}

func TestChangePasswordRejectsWrongCurrentWith400(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	access, _ := reg["accessToken"].(string)

	// Mauvais mot de passe actuel : 400 (JAMAIS 401, sinon le refresh transparent
	// des fronts s'enclencherait sur /me/password).
	rec, body := doJSON(t, h, http.MethodPut, "/v1/me/password",
		`{"currentPassword":"mauvais","newPassword":"un nouveau mot de passe solide"}`, access)
	if rec.Code != http.StatusBadRequest || body["code"] != "invalid_current_password" {
		t.Fatalf("code = %d, corps = %v (attendu 400 invalid_current_password)", rec.Code, body)
	}
}

func TestChangePasswordRejectsWeakNew(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	access, _ := reg["accessToken"].(string)

	rec, body := doJSON(t, h, http.MethodPut, "/v1/me/password",
		`{"currentPassword":"un mot de passe solide","newPassword":"court"}`, access)
	if rec.Code != http.StatusBadRequest || body["code"] != "weak_password" {
		t.Fatalf("code = %d, corps = %v (attendu 400 weak_password)", rec.Code, body)
	}
}

func TestDeleteMeErasesAccount(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	access, _ := reg["accessToken"].(string)

	rec, _ := doJSON(t, h, http.MethodDelete, "/v1/me", "", access)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("delete : code = %d, attendu 204", rec.Code)
	}
	// Le profil n'est plus accessible et la connexion échoue.
	rec, _ = doJSON(t, h, http.MethodGet, "/v1/me", "", access)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("GET /me après suppression : code = %d, attendu 401", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/login",
		`{"email":"marie@example.org","password":"un mot de passe solide"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("login après suppression : code = %d, attendu 401", rec.Code)
	}
}
