package auth

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
)

// Handler expose le service d'authentification en HTTP, conformément au
// contrat openapi.yaml.
type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

// Mount monte les routes sous le routeur donné (attendu : /v1).
func (h *Handler) Mount(r chi.Router) {
	r.Post("/auth/register", h.register)
	r.Post("/auth/login", h.login)
	r.Post("/auth/refresh", h.refresh)
	r.Post("/auth/logout", h.logout)
	r.Post("/auth/oauth/{provider}", h.oauth)
	r.Post("/auth/verify-email", h.verifyEmail)
	r.Post("/auth/resend-verification", h.resendVerification)

	r.Group(func(r chi.Router) {
		r.Use(h.RequireAuth)
		r.Get("/me", h.me)
		r.Patch("/me", h.updateMe)
		r.Put("/me/password", h.changePassword)
		r.Delete("/me", h.deleteMe)
	})
}

type tokenPairResponse struct {
	AccessToken  string `json:"accessToken"`
	RefreshToken string `json:"refreshToken"`
	ExpiresIn    int    `json:"expiresIn"`
}

type errorResponse struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email       string `json:"email"`
		Password    string `json:"password"`
		DisplayName string `json:"displayName"`
		// Optionnel : absent des clients antérieurs à la case CGU, qui doivent
		// continuer à pouvoir inscrire (cf. Service.Register).
		TermsAccepted bool `json:"termsAccepted"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	// L'inscription ne connecte plus : elle envoie un code de vérification. Les
	// tokens sont délivrés par /auth/verify-email une fois l'email confirmé.
	if err := h.svc.Register(r.Context(), req.Email, req.Password, req.DisplayName,
		req.TermsAccepted); err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{
		"email":                req.Email,
		"verificationRequired": true,
	})
}

func (h *Handler) verifyEmail(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
		Code  string `json:"code"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	pair, err := h.svc.VerifyEmail(r.Context(), req.Email, req.Code)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toResponse(pair))
}

func (h *Handler) resendVerification(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	// Réponse neutre (204) quel que soit le résultat : pas d'énumération.
	if err := h.svc.ResendVerification(r.Context(), req.Email); err != nil {
		writeAuthError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	pair, err := h.svc.Login(r.Context(), req.Email, req.Password)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toResponse(pair))
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RefreshToken string `json:"refreshToken"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	pair, err := h.svc.Refresh(r.Context(), req.RefreshToken)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toResponse(pair))
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	var req struct {
		RefreshToken string `json:"refreshToken"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	if err := h.svc.Logout(r.Context(), req.RefreshToken); err != nil {
		writeAuthError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) oauth(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IdentityToken string `json:"identityToken"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	provider := chi.URLParam(r, "provider")
	if provider != "apple" && provider != "google" {
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "unknown_provider", Message: "fournisseur inconnu"})
		return
	}
	pair, err := h.svc.OAuthLogin(r.Context(), provider, req.IdentityToken)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toResponse(pair))
}

// profileResponse est le corps de GET /me et PATCH /me.
type profileResponse struct {
	ID          string `json:"id"`
	Email       string `json:"email"`
	DisplayName string `json:"displayName"`
	Role        string `json:"role"`
	HasPassword bool   `json:"hasPassword"`
}

func toProfile(u User) profileResponse {
	return profileResponse{
		ID:          u.ID,
		Email:       u.Email,
		DisplayName: u.DisplayName,
		Role:        u.Role,
		HasPassword: u.HasPassword,
	}
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	userID, _ := UserIDFromContext(r.Context())
	user, err := h.svc.User(r.Context(), userID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			writeJSON(w, http.StatusUnauthorized, errorResponse{Code: "unauthorized", Message: "compte introuvable"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, errorResponse{Code: "internal", Message: "erreur interne"})
		return
	}
	writeJSON(w, http.StatusOK, toProfile(user))
}

func (h *Handler) updateMe(w http.ResponseWriter, r *http.Request) {
	userID, _ := UserIDFromContext(r.Context())
	var req struct {
		DisplayName string `json:"displayName"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	user, err := h.svc.UpdateProfile(r.Context(), userID, req.DisplayName)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toProfile(user))
}

func (h *Handler) changePassword(w http.ResponseWriter, r *http.Request) {
	userID, _ := UserIDFromContext(r.Context())
	var req struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	pair, err := h.svc.ChangePassword(r.Context(), userID, req.CurrentPassword, req.NewPassword)
	if err != nil {
		writeAuthError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toResponse(pair))
}

func (h *Handler) deleteMe(w http.ResponseWriter, r *http.Request) {
	userID, _ := UserIDFromContext(r.Context())
	if err := h.svc.DeleteAccount(r.Context(), userID); err != nil {
		writeAuthError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type contextKey struct{}

// UserIDFromContext retourne l'utilisateur authentifié posé par RequireAuth.
func UserIDFromContext(ctx context.Context) (string, bool) {
	id, ok := ctx.Value(contextKey{}).(string)
	return id, ok
}

// RequireAuth exige un access token Bearer valide et place le user ID dans
// le contexte de la requête.
func (h *Handler) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		token, ok := strings.CutPrefix(header, "Bearer ")
		if !ok || token == "" {
			writeJSON(w, http.StatusUnauthorized, errorResponse{Code: "unauthorized", Message: "access token requis"})
			return
		}
		userID, err := h.svc.Issuer().ParseAccessToken(token)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, errorResponse{Code: "unauthorized", Message: "access token invalide"})
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), contextKey{}, userID)))
	})
}

// OptionalAuth pose le user ID dans le contexte si un access token Bearer
// valide est présent, mais laisse toujours passer la requête (token absent ou
// invalide ⇒ anonyme). Sert les routes publiques dont la réponse dépend de
// l'identité — typiquement le catalogue, qui révèle en plus au propriétaire ses
// propres sentiers privés.
func (h *Handler) OptionalAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		if token, ok := strings.CutPrefix(header, "Bearer "); ok && token != "" {
			if userID, err := h.svc.Issuer().ParseAccessToken(token); err == nil {
				r = r.WithContext(context.WithValue(r.Context(), contextKey{}, userID))
			}
		}
		next.ServeHTTP(w, r)
	})
}

// RequireAdmin exige le rôle admin (à monter après RequireAuth). Le rôle est
// relu en base à chaque requête : une rétrogradation prend effet immédiatement.
func (h *Handler) RequireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		userID, ok := UserIDFromContext(r.Context())
		if !ok {
			writeJSON(w, http.StatusUnauthorized, errorResponse{Code: "unauthorized", Message: "access token requis"})
			return
		}
		user, err := h.svc.User(r.Context(), userID)
		if err != nil || user.Role != "admin" {
			writeJSON(w, http.StatusForbidden, errorResponse{Code: "forbidden", Message: "réservé aux administrateurs"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func toResponse(p TokenPair) tokenPairResponse {
	return tokenPairResponse{AccessToken: p.AccessToken, RefreshToken: p.RefreshToken, ExpiresIn: p.ExpiresIn}
}

// maxAuthBodyBytes borne la taille des corps JSON d'authentification : aucun
// endpoint d'auth n'a besoin de plus, et cela protège contre les corps abusifs.
const maxAuthBodyBytes = 64 << 10 // 64 KiB

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthBodyBytes)
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeJSON(w, http.StatusRequestEntityTooLarge, errorResponse{Code: "payload_too_large", Message: "corps de requête trop volumineux"})
			return false
		}
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "malformed_json", Message: "corps JSON invalide"})
		return false
	}
	return true
}

// writeAuthError traduit les erreurs du service en réponses HTTP stables,
// sans jamais divulguer de détail interne.
func writeAuthError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrEmailTaken):
		writeJSON(w, http.StatusConflict, errorResponse{Code: "email_taken", Message: "un compte existe déjà avec cet email"})
	case errors.Is(err, ErrInvalidEmail):
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "invalid_email", Message: "email invalide"})
	case errors.Is(err, ErrWeakPassword):
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "weak_password", Message: "12 caractères minimum"})
	case errors.Is(err, ErrInvalidCredentials):
		writeJSON(w, http.StatusUnauthorized, errorResponse{Code: "invalid_credentials", Message: "identifiants invalides"})
	case errors.Is(err, ErrEmailNotVerified):
		writeJSON(w, http.StatusForbidden, errorResponse{Code: "email_not_verified", Message: "email non vérifié"})
	case errors.Is(err, ErrInvalidCode):
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "invalid_code", Message: "code de vérification invalide ou expiré"})
	case errors.Is(err, ErrTooManyAttempts):
		writeJSON(w, http.StatusTooManyRequests, errorResponse{Code: "too_many_attempts", Message: "trop de tentatives, demandez un nouveau code"})
	case errors.Is(err, ErrWrongPassword):
		// 400 volontaire (pas 401) : un 401 déclencherait le refresh transparent
		// des fronts et masquerait l'erreur réelle.
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "invalid_current_password", Message: "mot de passe actuel incorrect"})
	case errors.Is(err, ErrNoPassword):
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "no_password_set", Message: "aucun mot de passe défini sur ce compte"})
	case errors.Is(err, ErrInvalidDisplayName):
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "invalid_display_name", Message: "nom d'affichage trop long"})
	case errors.Is(err, ErrInvalidToken), errors.Is(err, ErrTokenReused):
		writeJSON(w, http.StatusUnauthorized, errorResponse{Code: "invalid_token", Message: "token invalide ou révoqué"})
	case errors.Is(err, ErrOAuthEmailRequired):
		writeJSON(w, http.StatusBadRequest, errorResponse{Code: "oauth_email_required", Message: "email requis pour la connexion oauth"})
	case errors.Is(err, ErrOAuthEmailNotVerified):
		writeJSON(w, http.StatusForbidden, errorResponse{Code: "oauth_email_not_verified", Message: "email oauth non vérifié"})
	case errors.Is(err, ErrOAuthNotConfigured):
		writeJSON(w, http.StatusServiceUnavailable, errorResponse{Code: "oauth_not_configured", Message: "connexion oauth indisponible"})
	default:
		writeJSON(w, http.StatusInternalServerError, errorResponse{Code: "internal", Message: "erreur interne"})
	}
}

func writeJSON(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(body)
}
