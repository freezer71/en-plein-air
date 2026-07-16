package trips

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

type Handler struct {
	store *PgStore
}

func NewHandler(store *PgStore) *Handler { return &Handler{store: store} }

// Mount monte le CRUD des trips multi-jours — toutes les routes sont
// personnelles, donc protégées par le middleware d'auth fourni.
func (h *Handler) Mount(r chi.Router, requireAuth func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireAuth)
		r.Get("/me/trips", h.list)
		r.Post("/me/trips", h.create)
		r.Get("/me/trips/{tripID}", h.get)
		r.Patch("/me/trips/{tripID}", h.update)
		r.Delete("/me/trips/{tripID}", h.del)
	})
}

const (
	maxDays         = 30
	maxPartySize    = 12
	maxCheckedItems = 200
	maxItemIDLength = 64
)

// validateCuts : autant de coupures que de nuits, strictement croissantes,
// strictement à l'intérieur du tracé.
func validateCuts(cuts []int, days, lengthM int) bool {
	if len(cuts) != days-1 {
		return false
	}
	prev := 0
	for _, c := range cuts {
		if c <= prev || c >= lengthM {
			return false
		}
		prev = c
	}
	return true
}

func validateCheckedItems(items []string) bool {
	if len(items) > maxCheckedItems {
		return false
	}
	for _, it := range items {
		if it == "" || len(it) > maxItemIDLength {
			return false
		}
	}
	return true
}

// normalizeStartDate : "" efface la date ; sinon format AAAA-MM-JJ exigé.
func normalizeStartDate(raw *string) (*string, bool) {
	if raw == nil || *raw == "" {
		return nil, true
	}
	if _, err := time.Parse("2006-01-02", *raw); err != nil {
		return nil, false
	}
	return raw, true
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	q := r.URL.Query()

	// limit borné à tripsMax (défaut et plafond) ; non parseable → 400.
	limit := tripsMax
	if raw := q.Get("limit"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 {
			writeError(w, http.StatusBadRequest, "invalid_limit", "limit attend un entier positif")
			return
		}
		limit = min(v, tripsMax)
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

	list, err := h.store.List(r.Context(), userID, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	// Page pleine → il y a (probablement) une suite ; pas de COUNT global.
	var next *int
	if len(list) == limit {
		v := offset + len(list)
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"trips": list, "nextOffset": next})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	trip, err := h.store.Get(r.Context(), userID, chi.URLParam(r, "tripID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trip introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, trip)
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	var req struct {
		TrailID   string  `json:"trailId"`
		Days      int     `json:"days"`
		PartySize int     `json:"partySize"`
		StartDate *string `json:"startDate"`
		Cuts      []int   `json:"cuts"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if req.Days < 1 || req.Days > maxDays {
		writeError(w, http.StatusBadRequest, "invalid_days", "days attend un entier entre 1 et 30")
		return
	}
	if req.PartySize < 1 || req.PartySize > maxPartySize {
		writeError(w, http.StatusBadRequest, "invalid_party_size", "partySize attend un entier entre 1 et 12")
		return
	}
	startDate, ok := normalizeStartDate(req.StartDate)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_start_date", "startDate attend le format AAAA-MM-JJ")
		return
	}
	lengthM, err := h.store.TrailLengthM(r.Context(), req.TrailID, userID)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	if req.Cuts == nil {
		req.Cuts = []int{}
	}
	if !validateCuts(req.Cuts, req.Days, lengthM) {
		writeError(w, http.StatusBadRequest, "invalid_cuts",
			"cuts attend days-1 distances strictement croissantes, à l'intérieur du tracé")
		return
	}
	created, err := h.store.Create(r.Context(), userID, req.TrailID, req.Days, req.PartySize, startDate, req.Cuts)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	var req struct {
		Days         *int      `json:"days"`
		PartySize    *int      `json:"partySize"`
		StartDate    *string   `json:"startDate"`
		Cuts         *[]int    `json:"cuts"`
		CheckedItems *[]string `json:"checkedItems"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}

	// PATCH partiel : on fusionne avec l'existant puis on valide le résultat
	// complet (un changement de jours sans nouvelles coupures est incohérent).
	current, err := h.store.Get(r.Context(), userID, chi.URLParam(r, "tripID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trip introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}

	days := current.Days
	if req.Days != nil {
		days = *req.Days
	}
	partySize := current.PartySize
	if req.PartySize != nil {
		partySize = *req.PartySize
	}
	startDate := current.StartDate
	if req.StartDate != nil {
		normalized, ok := normalizeStartDate(req.StartDate)
		if !ok {
			writeError(w, http.StatusBadRequest, "invalid_start_date", "startDate attend le format AAAA-MM-JJ")
			return
		}
		startDate = normalized
	}
	cuts := current.Cuts
	if req.Cuts != nil {
		cuts = *req.Cuts
	}
	checkedItems := current.CheckedItems
	if req.CheckedItems != nil {
		checkedItems = *req.CheckedItems
	}

	if days < 1 || days > maxDays {
		writeError(w, http.StatusBadRequest, "invalid_days", "days attend un entier entre 1 et 30")
		return
	}
	if partySize < 1 || partySize > maxPartySize {
		writeError(w, http.StatusBadRequest, "invalid_party_size", "partySize attend un entier entre 1 et 12")
		return
	}
	if !validateCuts(cuts, days, current.Trail.LengthM) {
		writeError(w, http.StatusBadRequest, "invalid_cuts",
			"cuts attend days-1 distances strictement croissantes, à l'intérieur du tracé")
		return
	}
	if !validateCheckedItems(checkedItems) {
		writeError(w, http.StatusBadRequest, "invalid_checked_items",
			"checkedItems attend au plus 200 identifiants de moins de 64 caractères")
		return
	}

	updated, err := h.store.Update(r.Context(), userID, current.ID, days, partySize, startDate, cuts, checkedItems)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trip introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (h *Handler) del(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.Delete(r.Context(), userID, chi.URLParam(r, "tripID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trip introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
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
