package auth

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func newTestRouter() (http.Handler, *recordingSender) {
	svc, _, sender := newTestService()
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(svc).Mount(r)
	})
	return r, sender
}

// registerAndVerify inscrit un utilisateur via l'API puis vérifie son email
// avec le code capturé, et retourne le corps (tokens) de /auth/verify-email.
func registerAndVerify(t *testing.T, h http.Handler, sender *recordingSender, body string) map[string]any {
	t.Helper()
	rec, out := doJSON(t, h, http.MethodPost, "/v1/auth/register", body, "")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("register : code = %d, attendu 202 ; corps : %v", rec.Code, out)
	}
	code := sender.lastCode(t)
	to := sender.messages[len(sender.messages)-1].To
	rec, out = doJSON(t, h, http.MethodPost, "/v1/auth/verify-email",
		`{"email":`+strconv.Quote(to)+`,"code":`+strconv.Quote(code)+`}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("verify-email : code = %d ; corps : %v", rec.Code, out)
	}
	return out
}

func doJSON(t *testing.T, h http.Handler, method, path, body, bearer string) (*httptest.ResponseRecorder, map[string]any) {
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
		if err := json.Unmarshal(rec.Body.Bytes(), &decoded); err != nil {
			t.Fatalf("réponse non-JSON (%d) : %s", rec.Code, rec.Body.String())
		}
	}
	return rec, decoded
}

const registerBody = `{"email":"marie@example.org","password":"un mot de passe solide","displayName":"Marie"}`

func TestRegisterEndpointReturns202VerificationRequired(t *testing.T) {
	h, _ := newTestRouter()
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("code = %d, attendu 202 ; corps : %v", rec.Code, body)
	}
	if body["verificationRequired"] != true {
		t.Fatalf("verificationRequired attendu true : %v", body)
	}
	// L'inscription ne délivre AUCUN token tant que l'email n'est pas vérifié.
	for _, k := range []string{"accessToken", "refreshToken"} {
		if _, ok := body[k]; ok {
			t.Fatalf("aucun token ne doit être délivré à l'inscription, or %q présent : %v", k, body)
		}
	}
}

func TestVerifyEmailReturnsTokens(t *testing.T) {
	h, sender := newTestRouter()
	body := registerAndVerify(t, h, sender, registerBody)
	for _, k := range []string{"accessToken", "refreshToken", "expiresIn"} {
		if _, ok := body[k]; !ok {
			t.Fatalf("champ %q absent de la réponse verify-email : %v", k, body)
		}
	}
}

func TestVerifyEmailRejectsWrongCode(t *testing.T) {
	h, _ := newTestRouter()
	doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/verify-email",
		`{"email":"marie@example.org","code":"000000"}`, "")
	if rec.Code != http.StatusBadRequest || body["code"] != "invalid_code" {
		t.Fatalf("code faux : code = %d, corps = %v (attendu 400 invalid_code)", rec.Code, body)
	}
}

func TestRegisterEndpointRejectsWeakPassword(t *testing.T) {
	h, _ := newTestRouter()
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/register",
		`{"email":"marie@example.org","password":"court"}`, "")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("code = %d, attendu 400", rec.Code)
	}
	if body["code"] != "weak_password" {
		t.Fatalf("code d'erreur = %v, attendu weak_password", body["code"])
	}
}

func TestRegisterEndpointRejectsDuplicate(t *testing.T) {
	h, _ := newTestRouter()
	doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	if rec.Code != http.StatusConflict {
		t.Fatalf("code = %d, attendu 409 ; corps : %v", rec.Code, body)
	}
}

func TestRegisterEndpointRejectsMalformedJSON(t *testing.T) {
	h, _ := newTestRouter()
	rec, _ := doJSON(t, h, http.MethodPost, "/v1/auth/register", `{"email":`, "")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("code = %d, attendu 400", rec.Code)
	}
}

func TestLoginEndpoint(t *testing.T) {
	h, sender := newTestRouter()
	registerAndVerify(t, h, sender, registerBody)

	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/login",
		`{"email":"marie@example.org","password":"un mot de passe solide"}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d, attendu 200 ; corps : %v", rec.Code, body)
	}

	rec, body = doJSON(t, h, http.MethodPost, "/v1/auth/login",
		`{"email":"marie@example.org","password":"mauvais mot de passe"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("code = %d, attendu 401 ; corps : %v", rec.Code, body)
	}
}

func TestLoginEndpointRejectsUnverifiedEmail(t *testing.T) {
	h, _ := newTestRouter()
	doJSON(t, h, http.MethodPost, "/v1/auth/register", registerBody, "")
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/login",
		`{"email":"marie@example.org","password":"un mot de passe solide"}`, "")
	if rec.Code != http.StatusForbidden || body["code"] != "email_not_verified" {
		t.Fatalf("login non vérifié : code = %d, corps = %v (attendu 403 email_not_verified)", rec.Code, body)
	}
}

func TestRefreshEndpointRotatesAndDetectsReuse(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	refresh1, _ := reg["refreshToken"].(string)

	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/refresh",
		`{"refreshToken":"`+refresh1+`"}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("refresh : code = %d ; corps : %v", rec.Code, body)
	}

	// Réutilisation de l'ancien token → 401.
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/refresh",
		`{"refreshToken":"`+refresh1+`"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("réutilisation : code = %d, attendu 401", rec.Code)
	}
}

func TestOAuthEndpoint(t *testing.T) {
	h, _ := newTestRouter()
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/oauth/apple",
		`{"identityToken":"apple:sub-1:m@icloud.example"}`, "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d ; corps : %v", rec.Code, body)
	}
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/oauth/apple",
		`{"identityToken":"n-importe-quoi"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("token invalide : code = %d, attendu 401", rec.Code)
	}
}

func TestLogoutEndpointRevokesAndIsIdempotent(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	refresh, _ := reg["refreshToken"].(string)

	// Déconnexion → 204.
	rec, _ := doJSON(t, h, http.MethodPost, "/v1/auth/logout",
		`{"refreshToken":"`+refresh+`"}`, "")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("logout : code = %d, attendu 204", rec.Code)
	}
	// Le refresh token révoqué ne fonctionne plus.
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/refresh",
		`{"refreshToken":"`+refresh+`"}`, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("refresh après logout : code = %d, attendu 401", rec.Code)
	}
	// Idempotent : re-déconnexion du même token → toujours 204.
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/logout",
		`{"refreshToken":"`+refresh+`"}`, "")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("logout idempotent : code = %d, attendu 204", rec.Code)
	}
	// Token inconnu → toujours 204 (pas d'énumération, idempotence).
	rec, _ = doJSON(t, h, http.MethodPost, "/v1/auth/logout",
		`{"refreshToken":"token-jamais-emis"}`, "")
	if rec.Code != http.StatusNoContent {
		t.Fatalf("logout token inconnu : code = %d, attendu 204", rec.Code)
	}
}

func TestOAuthEndpointRejectsUnknownProvider(t *testing.T) {
	h, _ := newTestRouter()
	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/oauth/github",
		`{"identityToken":"peu-importe"}`, "")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("code = %d, attendu 400 ; corps : %v", rec.Code, body)
	}
	if body["code"] != "unknown_provider" {
		t.Fatalf("code d'erreur = %v, attendu unknown_provider", body["code"])
	}
}

func TestAuthRejectsOversizedBody(t *testing.T) {
	h, _ := newTestRouter()
	huge := `{"email":"marie@example.org","password":"un mot de passe solide","displayName":"` +
		strings.Repeat("x", 70*1024) + `"}`
	rec, _ := doJSON(t, h, http.MethodPost, "/v1/auth/register", huge, "")
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("corps volumineux : code = %d, attendu 413", rec.Code)
	}
}

func TestMeEndpointRequiresValidBearer(t *testing.T) {
	h, sender := newTestRouter()
	reg := registerAndVerify(t, h, sender, registerBody)
	access, _ := reg["accessToken"].(string)

	rec, body := doJSON(t, h, http.MethodGet, "/v1/me", "", access)
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d ; corps : %v", rec.Code, body)
	}
	if body["email"] != "marie@example.org" || body["displayName"] != "Marie" {
		t.Fatalf("profil inattendu : %v", body)
	}
	if body["hasPassword"] != true {
		t.Fatalf("hasPassword attendu true : %v", body)
	}

	rec, _ = doJSON(t, h, http.MethodGet, "/v1/me", "", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans bearer : code = %d, attendu 401", rec.Code)
	}
	rec, _ = doJSON(t, h, http.MethodGet, "/v1/me", "", "jeton.bidon.x")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("bearer invalide : code = %d, attendu 401", rec.Code)
	}
}
