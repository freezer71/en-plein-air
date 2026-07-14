package trails

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/seed"
)

// enrichTimeout borne le temps passé sur les appels Overpass (bivouac + POI)
// pour rester sous le timeout de requête global (30 s) : au-delà, on renvoie un
// enrichissement partiel plutôt que d'échouer, et l'utilisateur peut recalculer.
const enrichTimeout = 25 * time.Second

// gpxMax borne la taille du corps d'une importation GPX (5 Mo) : une trace
// de rando reste bien en deçà, mais on refuse une charge abusive.
const gpxMax = 5 << 20

// MineHandler expose l'importation et la gestion des traces GPX privées d'un
// utilisateur. Réutilise tout le pipeline de l'import admin (parsing GPX,
// altimétrie, enrichissement, bivouacs/POI) mais sous requireAuth seul, avec
// un store scopé par user_id et une table dédiée.
type MineHandler struct {
	store      *PgStore
	elevations ElevationFetcher
	waterways  WaterwayFetcher
	pois       PoiFetcher
}

func NewMineHandler(store *PgStore, elevations ElevationFetcher, waterways WaterwayFetcher) *MineHandler {
	if elevations == nil {
		elevations = &OpenMeteoElevations{}
	}
	if waterways == nil {
		waterways = &OverpassWaterways{}
	}
	return &MineHandler{
		store:      store,
		elevations: elevations,
		waterways:  waterways,
		pois:       &OverpassPois{},
	}
}

func (h *MineHandler) Mount(r chi.Router, requireAuth func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireAuth)
		r.Get("/me/trails", h.list)
		r.Post("/me/trails", h.create)
		r.Get("/me/trails/{trailID}", h.get)
		r.Delete("/me/trails/{trailID}", h.delete)
		r.Get("/me/trails/{trailID}/gpx", h.exportGPX)
		r.Post("/me/trails/{trailID}/recompute", h.recompute)
	})
}

// recomputeStepM : pas de rééchantillonnage du tracé pour le recalcul (100 m,
// comme cmd/backfill-spots).
const recomputeStepM = 100

// recompute relance le calcul des suggestions de bivouac et des POI eau/camp
// d'une trace, à partir du tracé et du profil déjà stockés — utile quand
// l'enrichissement initial a échoué (Overpass indisponible à l'import).
func (h *MineHandler) recompute(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	id := chi.URLParam(r, "trailID")
	trail, err := h.store.GetUserTrail(r.Context(), userID, id)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}

	line := geometryToPoints(trail.GeometryGeoJSON)
	if len(line) >= 2 && len(trail.ElevationProfile) > 0 {
		points, dists := seed.Resample(line, recomputeStepM)
		elevations := make([]float64, len(points))
		for i, d := range dists {
			elevations[i] = seed.ElevationAt(trail.ElevationProfile, d)
		}
		// Borné pour rester sous le timeout de requête ; l'écriture DB utilise
		// le contexte de requête (non annulé) pour ne pas échouer si Overpass
		// a épuisé le budget.
		enrichCtx, cancel := context.WithTimeout(r.Context(), enrichTimeout)
		defer cancel()
		spots := ComputeBivouacSpots(enrichCtx, h.waterways, points, dists, elevations)
		pois := ComputeTrailPois(enrichCtx, h.pois, points, dists)
		if err := h.store.UpdateUserTrailEnrichment(r.Context(), userID, id, spots, pois); err != nil {
			if errors.Is(err, ErrNotFound) {
				writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
			} else {
				writeError(w, http.StatusInternalServerError, "internal", "recalcul impossible")
			}
			return
		}
		if trail, err = h.store.GetUserTrail(r.Context(), userID, id); err != nil {
			writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
			return
		}
	}
	writeJSON(w, http.StatusOK, trail)
}

// geometryToPoints aplatit une géométrie GeoJSON MultiLineString en polyligne.
func geometryToPoints(geo json.RawMessage) []seed.Point {
	var g struct {
		Coordinates [][][2]float64 `json:"coordinates"`
	}
	if json.Unmarshal(geo, &g) != nil {
		return nil
	}
	var line []seed.Point
	for _, part := range g.Coordinates {
		for _, c := range part {
			line = append(line, seed.Point{Lng: c[0], Lat: c[1]})
		}
	}
	return line
}

func (h *MineHandler) list(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	list, err := h.store.ListUserTrails(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"trails": list})
}

func (h *MineHandler) create(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())

	r.Body = http.MaxBytesReader(w, r.Body, gpxMax)
	var req struct {
		Name        string `json:"name"`
		Ref         string `json:"ref"`
		Description string `json:"description"`
		GPX         string `json:"gpx"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "fichier GPX trop volumineux")
			return
		}
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}

	points, elevations, err := ParseGPX([]byte(req.GPX))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_gpx", err.Error())
		return
	}
	if elevations == nil {
		if elevations, err = h.elevations.Elevations(r.Context(), points); err != nil {
			writeError(w, http.StatusBadGateway, "elevation_unavailable",
				"altimétrie indisponible — réessayez ou fournissez un GPX avec altitudes")
			return
		}
	}

	enriched := enrich(points, elevations)
	// Suggestions bivouac + POI eau/camp : best effort, comme l'import admin —
	// un échec (Overpass indisponible) renvoie des tableaux vides sans faire
	// échouer l'importation. Borné pour ne pas dépasser le timeout de requête.
	enrichCtx, cancel := context.WithTimeout(r.Context(), enrichTimeout)
	defer cancel()
	spots := ComputeBivouacSpots(enrichCtx, h.waterways, points, enriched.Dists, elevations)
	pois := ComputeTrailPois(enrichCtx, h.pois, points, enriched.Dists)

	detail, err := h.store.InsertUserTrail(r.Context(), userID, NewUserTrail{
		Name:         trailName(req.Name, req.GPX),
		Ref:          strings.TrimSpace(req.Ref),
		Description:  strings.TrimSpace(req.Description),
		Points:       points,
		Enrichment:   enriched,
		BivouacSpots: spots,
		Pois:         pois,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "importation impossible")
		return
	}
	writeJSON(w, http.StatusCreated, detail)
}

func (h *MineHandler) get(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	detail, err := h.store.GetUserTrail(r.Context(), userID, chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (h *MineHandler) delete(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.DeleteUserTrail(r.Context(), userID, chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *MineHandler) exportGPX(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	t, err := h.store.GetUserTrail(r.Context(), userID, chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	// WriteGPX travaille sur un Detail du catalogue : on n'en renseigne que les
	// champs qu'il consomme (nom, géométrie, profil altimétrique).
	data, err := WriteGPX(Detail{
		Summary:          Summary{Name: t.Name},
		GeometryGeoJSON:  t.GeometryGeoJSON,
		ElevationProfile: t.ElevationProfile,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.Header().Set("Content-Type", "application/gpx+xml")
	w.Header().Set("Content-Disposition", `attachment; filename="`+t.ID+`.gpx"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

// trailName choisit le nom de la trace : celui fourni par l'utilisateur, sinon
// le nom porté par le GPX (<trk><name> ou <metadata><name>), sinon un défaut.
func trailName(provided, gpx string) string {
	if n := strings.TrimSpace(provided); n != "" {
		return n
	}
	var doc struct {
		Metadata struct {
			Name string `xml:"name"`
		} `xml:"metadata"`
		Track struct {
			Name string `xml:"name"`
		} `xml:"trk"`
	}
	if err := xml.Unmarshal([]byte(gpx), &doc); err == nil {
		if n := strings.TrimSpace(doc.Track.Name); n != "" {
			return n
		}
		if n := strings.TrimSpace(doc.Metadata.Name); n != "" {
			return n
		}
	}
	return "Trace importée"
}
