package zones

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
)

type Handler struct {
	store *PgStore
}

func NewHandler(store *PgStore) *Handler { return &Handler{store: store} }

// Mount monte les routes zones sous /v1. La couche carte est publique et
// anonyme ; le verdict par sentier passe par optionalAuth pour que le
// propriétaire d'une trace privée y ait droit aussi.
func (h *Handler) Mount(r chi.Router, optionalAuth func(http.Handler) http.Handler) {
	r.Get("/zones-bivouac", h.listByBBox)
	r.Group(func(r chi.Router) {
		r.Use(optionalAuth)
		r.Get("/trails/{slug}/reglementation", h.trailReglementation)
	})
}

// maxBBoxDeg2 borne l'étendue demandable (en degrés carrés) : les fronts
// chargent la couche par tuiles de 0,5° snappées, jamais la France entière.
const maxBBoxDeg2 = 4.0

// parseBBox valide « minLng,minLat,maxLng,maxLat » (ordre GeoJSON/MapLibre).
func parseBBox(raw string) (BBox, error) {
	parts := strings.Split(raw, ",")
	if len(parts) != 4 {
		return BBox{}, errors.New("bbox attend « minLng,minLat,maxLng,maxLat »")
	}
	vals := make([]float64, 4)
	for i, p := range parts {
		v, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil {
			return BBox{}, errors.New("bbox attend quatre nombres décimaux")
		}
		vals[i] = v
	}
	b := BBox{MinLng: vals[0], MinLat: vals[1], MaxLng: vals[2], MaxLat: vals[3]}
	if b.MinLng < -180 || b.MaxLng > 180 || b.MinLat < -90 || b.MaxLat > 90 {
		return BBox{}, errors.New("bbox hors des bornes WGS84")
	}
	if b.MinLng >= b.MaxLng || b.MinLat >= b.MaxLat {
		return BBox{}, errors.New("bbox attend min < max sur chaque axe")
	}
	if aire := (b.MaxLng - b.MinLng) * (b.MaxLat - b.MinLat); aire > maxBBoxDeg2 {
		return BBox{}, fmt.Errorf("bbox trop étendu (%.1f deg², max %.0f)", aire, maxBBoxDeg2)
	}
	return b, nil
}

// mapProperties est le bloc properties de chaque Feature de la couche carte :
// tout ce qu'il faut pour colorer et remplir un popup sans second appel.
type mapProperties struct {
	ID            string   `json:"id"`
	Type          TypeZone `json:"type"`
	Statut        Statut   `json:"statut"`
	NomSite       string   `json:"nomSite"`
	Regle         string   `json:"regle"`
	URLOfficielle *string  `json:"urlOfficielle,omitempty"`
	URLFiche      *string  `json:"urlFiche,omitempty"`
}

type mapFeatureJSON struct {
	Type       string          `json:"type"`
	Geometry   json.RawMessage `json:"geometry"`
	Properties mapProperties   `json:"properties"`
}

// listByBBox répond à GET /v1/zones-bivouac?bbox=… par une FeatureCollection
// GeoJSON des zones simplifiées croisant l'emprise.
func (h *Handler) listByBBox(w http.ResponseWriter, r *http.Request) {
	bbox, err := parseBBox(r.URL.Query().Get("bbox"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_bbox", err.Error())
		return
	}
	features, err := h.store.FeaturesByBBox(r.Context(), bbox)
	if err != nil {
		slog.Error("zones bivouac : lecture bbox impossible", "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	if len(features) == maxMapFeatures {
		// Sans le bbox : c'est l'emprise de carte de l'utilisateur. Le plafond
		// atteint est l'information utile, pas où il l'a été.
		slog.Warn("zones bivouac : plafond de la couche carte atteint, réponse tronquée",
			"max", maxMapFeatures)
	}

	out := make([]mapFeatureJSON, 0, len(features))
	for _, f := range features {
		out = append(out, mapFeatureJSON{
			Type:     "Feature",
			Geometry: f.Geometry,
			Properties: mapProperties{
				ID: f.ID, Type: f.Type, Statut: f.Statut, NomSite: f.NomSite,
				Regle: f.Regle, URLOfficielle: f.URLOfficielle, URLFiche: f.URLFiche,
			},
		})
	}
	// Les périmètres bougent au rythme des décrets : un jour de cache CDN /
	// navigateur est confortable et soulage les balades de carte.
	w.Header().Set("Cache-Control", "public, max-age=86400")
	writeJSON(w, http.StatusOK, map[string]any{"type": "FeatureCollection", "features": out})
}

// trailReglementation répond à GET /v1/trails/{slug}/reglementation : zones
// croisées par le tracé et verdict agrégé le plus restrictif.
func (h *Handler) trailReglementation(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := auth.UserIDFromContext(r.Context())
	zones, err := h.store.ZonesForTrail(r.Context(), chi.URLParam(r, "slug"), viewerID)
	if errors.Is(err, ErrTrailNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		slog.Error("zones bivouac : verdict sentier impossible", "err", err,
			"slug", chi.URLParam(r, "slug"))
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"verdict": Verdict(zones), "zones": zones})
}

func writeJSON(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, code int, errCode, message string) {
	writeJSON(w, code, map[string]string{"code": errCode, "message": message})
}
