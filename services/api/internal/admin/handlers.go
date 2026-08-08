// Package admin expose le back-office : chiffres clés du tableau de bord et
// gestion des comptes. Transverse par nature (users, trails, trips,
// trail_reports), il n'est monté que derrière requireAuth + requireAdmin.
//
// La gestion des contenus, elle, reste dans internal/trails : scinder
// /admin/trails entre deux packages serait illisible.
package admin

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

// AccountDeleter efface définitivement un compte (droit à l'effacement).
// Implémenté par *auth.Service : la suppression administrative réutilise
// exactement celle de DELETE /me — cascade comprise — au lieu de la redéfinir.
type AccountDeleter interface {
	DeleteAccount(ctx context.Context, userID string) error
}

type Handler struct {
	store    *PgStore
	accounts AccountDeleter
}

func NewHandler(store *PgStore, accounts AccountDeleter) *Handler {
	return &Handler{store: store, accounts: accounts}
}

func (h *Handler) Mount(r chi.Router, requireAuth, requireAdmin func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireAuth, requireAdmin)
		r.Get("/admin/stats", h.stats)
		r.Get("/admin/users", h.listUsers)
		r.Get("/admin/users/{userID}", h.getUser)
		r.Patch("/admin/users/{userID}", h.updateUser)
		r.Delete("/admin/users/{userID}", h.deleteUser)
	})
}

// Bornes de pagination, alignées sur le reste de l'API.
const (
	usersLimitDefault = 50
	usersLimitMax     = 100
)

// uuidRe garde les routes /admin/users/{userID} : un identifiant malformé est
// une ressource introuvable, jamais une erreur interne — la suppression
// remonterait sinon une erreur de cast Postgres en 500.
var uuidRe = regexp.MustCompile(
	`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func (h *Handler) stats(w http.ResponseWriter, r *http.Request) {
	st, err := h.store.Stats(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (h *Handler) listUsers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()

	limit := usersLimitDefault
	if raw := q.Get("limit"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 {
			writeError(w, http.StatusBadRequest, "invalid_limit", "limit attend un entier positif")
			return
		}
		limit = min(v, usersLimitMax)
	}

	offset := 0
	if raw := q.Get("offset"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 0 {
			writeError(w, http.StatusBadRequest, "invalid_offset", "offset attend un entier positif ou nul")
			return
		}
		offset = v
	}

	list, err := h.store.ListUsers(r.Context(), q.Get("q"), limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	var next *int
	if len(list) == limit {
		v := offset + len(list)
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"users": list, "nextOffset": next})
}

func (h *Handler) getUser(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "userID")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "not_found", "compte introuvable")
		return
	}
	detail, err := h.store.GetUser(r.Context(), id)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "compte introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

// updateUser change le rôle d'un compte.
//
// Interdire l'auto-rétrogradation suffit à garantir qu'il reste toujours au
// moins un administrateur : l'acteur en est un par construction (requireAdmin)
// et ne peut retirer le rôle que d'un autre compte. La garde ErrLastAdmin du
// store est une défense en profondeur.
//
// Les refus de conflit répondent 409 et non 401 : la requête est bien formée,
// c'est l'état qui l'interdit — et un 401 déclencherait un rafraîchissement de
// session inutile côté web et mobile.
func (h *Handler) updateUser(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "userID")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "not_found", "compte introuvable")
		return
	}
	var req struct {
		Role string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if req.Role != "user" && req.Role != "admin" {
		writeError(w, http.StatusBadRequest, "invalid_role", "role attend « user » ou « admin »")
		return
	}

	actor, _ := auth.UserIDFromContext(r.Context())
	if id == actor && req.Role != "admin" {
		writeError(w, http.StatusConflict, "self_demotion",
			"un administrateur ne peut pas se retirer son propre rôle")
		return
	}

	err := h.store.SetRole(r.Context(), id, req.Role)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "compte introuvable")
		return
	}
	if errors.Is(err, ErrLastAdmin) {
		writeError(w, http.StatusConflict, "last_admin",
			"il doit rester au moins un administrateur")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	slog.Info("admin : rôle modifié", "compte", id, "role", req.Role, "par", actor)

	detail, err := h.store.GetUser(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

// deleteUser efface un compte à la demande d'un administrateur.
//
// Attention à l'asymétrie avec la suppression d'un sentier, qui n'est qu'un
// soft-delete : ici la cascade détruit physiquement les traces importées du
// compte, ses sorties, ses favoris et ses points de repère. Les signalements
// qu'il a émis survivent, détachés (reporter_id à NULL), pour que la file de
// modération reste exploitable.
func (h *Handler) deleteUser(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "userID")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "not_found", "compte introuvable")
		return
	}
	actor, _ := auth.UserIDFromContext(r.Context())
	if id == actor {
		writeError(w, http.StatusConflict, "self_deletion",
			"supprimez votre propre compte depuis votre profil")
		return
	}

	err := h.accounts.DeleteAccount(r.Context(), id)
	if errors.Is(err, auth.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "compte introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "suppression impossible")
		return
	}
	// Traçabilité : identifiants seulement, jamais l'email — pas de donnée
	// personnelle dans les logs.
	slog.Info("admin : compte supprimé", "compte", id, "par", actor)
	w.WriteHeader(http.StatusNoContent)
}

func writeJSON(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, code int, errCode, message string) {
	writeJSON(w, code, map[string]string{"code": errCode, "message": message})
}
