package trails

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

type Handler struct {
	store *PgStore
	// reportSalt : clé du HMAC qui anonymise l'IP d'un signalement anonyme.
	reportSalt string
}

func NewHandler(store *PgStore, reportSalt string) *Handler {
	return &Handler{store: store, reportSalt: reportSalt}
}

// Mount monte les routes du catalogue sous /v1. Les lectures passent par
// optionalAuth : anonymes pour le public, mais elles révèlent en plus au
// propriétaire authentifié ses propres sentiers privés. Les routes personnelles
// (sauvegardés, checkpoints) restent protégées par requireAuth.
func (h *Handler) Mount(r chi.Router, requireAuth, optionalAuth func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(optionalAuth)
		r.Get("/trails", h.list)
		r.Get("/trails/{slug}", h.get)
		r.Get("/trails/{slug}/gpx", h.exportGPX)
		r.Get("/trails/{slug}/bivouac-spots", h.listBivouacSpots)
		r.Get("/trails/{slug}/pois", h.listPois)
		// Signalement sans compte : le catalogue se consulte sans compte, la
		// voie de recours doit être ouverte aux mêmes personnes.
		r.Post("/trails/{slug}/report", h.report)
	})

	r.Group(func(r chi.Router) {
		r.Use(requireAuth)
		r.Get("/me/saved-trails", h.listSaved)
		r.Get("/me/blocked-authors", h.listBlockedAuthors)
		r.Put("/me/blocked-authors/{userID}", h.blockAuthor)
		r.Delete("/me/blocked-authors/{userID}", h.unblockAuthor)
		r.Put("/me/saved-trails/{trailID}", h.save)
		r.Delete("/me/saved-trails/{trailID}", h.unsave)
		r.Get("/trails/{slug}/checkpoints", h.listCheckpoints)
		r.Post("/trails/{slug}/checkpoints", h.createCheckpoint)
		r.Delete("/me/checkpoints/{checkpointID}", h.deleteCheckpoint)
	})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()

	var near *Near
	if raw := q.Get("near"); raw != "" {
		parts := strings.SplitN(raw, ",", 2)
		if len(parts) != 2 {
			writeError(w, http.StatusBadRequest, "invalid_near", "near attend « lat,lng »")
			return
		}
		lat, errLat := strconv.ParseFloat(strings.TrimSpace(parts[0]), 64)
		lng, errLng := strconv.ParseFloat(strings.TrimSpace(parts[1]), 64)
		if errLat != nil || errLng != nil || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
			writeError(w, http.StatusBadRequest, "invalid_near", "near attend « lat,lng »")
			return
		}
		near = &Near{Lat: lat, Lng: lng}
	}

	// Mode carte : emprise « minLng,minLat,maxLng,maxLat », exclusif avec
	// near (deux logiques de tri incompatibles), pagination ignorée.
	var bbox *BBox
	if raw := q.Get("bbox"); raw != "" {
		if near != nil {
			writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox et near sont exclusifs")
			return
		}
		parts := strings.Split(raw, ",")
		if len(parts) != 4 {
			writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox attend « minLng,minLat,maxLng,maxLat »")
			return
		}
		vals := make([]float64, 4)
		for i, part := range parts {
			v, err := strconv.ParseFloat(strings.TrimSpace(part), 64)
			if err != nil {
				writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox attend « minLng,minLat,maxLng,maxLat »")
				return
			}
			vals[i] = v
		}
		b := BBox{MinLng: vals[0], MinLat: vals[1], MaxLng: vals[2], MaxLat: vals[3]}
		if b.MinLng < -180 || b.MaxLng > 180 || b.MinLat < -90 || b.MaxLat > 90 ||
			b.MinLng >= b.MaxLng || b.MinLat >= b.MaxLat {
			writeError(w, http.StatusBadRequest, "invalid_bbox", "bbox attend « minLng,minLat,maxLng,maxLat »")
			return
		}
		bbox = &b
	}

	// limit non parseable (ou < 1) → 400, pour la cohérence avec offset/radius
	// ci-dessous (le clamp du plafond à 100 reste silencieux, cf. normalize).
	limit := 0
	if raw := q.Get("limit"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 {
			writeError(w, http.StatusBadRequest, "invalid_limit", "limit attend un entier positif")
			return
		}
		limit = v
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

	// Rayon en mètres autour de « near » (le clamp 1–100 km est silencieux,
	// cf. normalize) ; ignoré sans « near ».
	radius := 0
	if raw := q.Get("radius"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v <= 0 {
			writeError(w, http.StatusBadRequest, "invalid_radius", "radius attend un entier positif en mètres")
			return
		}
		if near != nil {
			radius = v
		}
	}

	var efforts []int
	if raw := q.Get("effort"); raw != "" {
		for _, part := range strings.Split(raw, ",") {
			level, err := strconv.Atoi(strings.TrimSpace(part))
			if err != nil || level < 1 || level > 5 {
				writeError(w, http.StatusBadRequest, "invalid_effort", "effort attend des niveaux 1 à 5 séparés par des virgules")
				return
			}
			efforts = append(efforts, level)
		}
	}

	viewerID, _ := auth.UserIDFromContext(r.Context())
	params := ListParams{Near: near, RadiusM: radius, Q: q.Get("q"), BBox: bbox,
		Efforts: efforts, Limit: limit, Offset: offset, ViewerID: viewerID}.normalize()
	list, err := h.store.List(r.Context(), params)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	// Page pleine → il y a (probablement) une suite ; pas de COUNT global.
	// Quand le total est un multiple exact du limit, la dernière page pleine
	// renvoie un nextOffset menant à une page vide — le client s'y arrête.
	// Mode bbox : jamais de suite.
	var next *int
	if params.BBox == nil && len(list) == params.Limit {
		v := params.Offset + len(list)
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"trails": list, "nextOffset": next})
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := auth.UserIDFromContext(r.Context())
	detail, err := h.store.GetBySlug(r.Context(), chi.URLParam(r, "slug"), viewerID)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (h *Handler) exportGPX(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := auth.UserIDFromContext(r.Context())
	detail, err := h.store.GetBySlug(r.Context(), chi.URLParam(r, "slug"), viewerID)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	data, err := WriteGPX(detail)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.Header().Set("Content-Type", "application/gpx+xml")
	w.Header().Set("Content-Disposition", `attachment; filename="`+detail.Slug+`.gpx"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (h *Handler) listSaved(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	list, err := h.store.ListSaved(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"trails": list})
}

func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.Save(r.Context(), userID, chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) unsave(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.Unsave(r.Context(), userID, chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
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
