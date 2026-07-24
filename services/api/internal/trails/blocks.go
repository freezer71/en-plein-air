package trails

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

// ErrSelfBlock : tentative de se masquer soi-même (ses propres traces
// disparaîtraient de son app).
var ErrSelfBlock = errors.New("masquage de soi-même")

// listBlockedAuthors renvoie les auteurs masqués par l'utilisateur courant, pour
// que le masquage reste réversible depuis « Mon compte ».
func (h *Handler) listBlockedAuthors(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	list, err := h.store.ListBlockedAuthors(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"authors": list})
}

// blockAuthor masque tous les contenus publiés par un auteur. Idempotent (PUT) :
// masquer deux fois n'est pas une erreur.
func (h *Handler) blockAuthor(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.BlockAuthor(r.Context(), userID, chi.URLParam(r, "userID"))
	if errors.Is(err, ErrSelfBlock) {
		writeError(w, http.StatusBadRequest, "cannot_block_self",
			"impossible de masquer ses propres contenus")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "utilisateur introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unblockAuthor(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.UnblockAuthor(r.Context(), userID, chi.URLParam(r, "userID"))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
