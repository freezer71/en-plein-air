package trails

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/seed"
)

// enrichTimeout borne le temps passé sur les deux appels amont (cours d'eau
// via Overpass pour les bivouacs, POI eau/camp via le WFS Géoplateforme) du
// recalcul synchrone, pour rester sous le timeout de requête global (30 s) :
// au-delà, on renvoie un enrichissement partiel plutôt que d'échouer.
const enrichTimeout = 25 * time.Second

// enrichBackgroundTimeout : budget des deux requêtes amont (Overpass, WFS
// Géoplateforme) de l'enrichissement en tâche de fond après un import — plus
// généreux, aucune requête HTTP n'attend dessus.
const enrichBackgroundTimeout = 60 * time.Second

// gpxMax borne la taille du corps d'une importation GPX (5 Mo) : une trace
// de rando reste bien en deçà, mais on refuse une charge abusive.
const gpxMax = 5 << 20

// MineHandler expose l'importation et la gestion des traces GPX d'un
// utilisateur. Réutilise tout le pipeline de l'import admin (parsing GPX,
// altimétrie, enrichissement, bivouacs/POI) mais sous requireAuth seul : les
// traces vivent dans le catalogue `trails` (owner_id + visibility), scopées par
// propriétaire. Publiques ou privées, elles ont la même mécanique que les
// sentiers du catalogue (guidage, trips, checkpoints, favoris).
type MineHandler struct {
	store      *PgStore
	elevations ElevationFetcher
	waterways  WaterwayFetcher
	pois       PoiFetcher
	// enrichDone, si renseigné (tests), est appelé à la fin de l'enrichissement
	// en tâche de fond — permet de s'y synchroniser sans polling ni sleep.
	enrichDone func(slug string)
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
		pois:       &GeoplateformePois{},
	}
}

func (h *MineHandler) Mount(r chi.Router, requireAuth func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireAuth)
		r.Get("/me/trails", h.list)
		r.Post("/me/trails", h.create)
		r.Get("/me/trails/{trailID}", h.get)
		r.Patch("/me/trails/{trailID}", h.patch)
		r.Delete("/me/trails/{trailID}", h.delete)
		r.Get("/me/trails/{trailID}/gpx", h.exportGPX)
		r.Post("/me/trails/{trailID}/recompute", h.recompute)
	})
}

// mineDetail compose la réponse détaillée d'une trace du propriétaire : le
// sentier + son enrichissement rechargé depuis les tables (source de vérité,
// tableaux jamais nuls).
func (h *MineHandler) mineDetail(ctx context.Context, userID, id string) (MineDetail, error) {
	d, err := h.store.GetMine(ctx, userID, id)
	if err != nil {
		return MineDetail{}, err
	}
	spots, err := h.store.ListBivouacSpots(ctx, d.Slug, userID)
	if err != nil {
		return MineDetail{}, err
	}
	pois, err := h.store.ListPois(ctx, d.Slug, userID)
	if err != nil {
		return MineDetail{}, err
	}
	return MineDetail{Detail: d, BivouacSpots: spots, Pois: pois}, nil
}

func (h *MineHandler) list(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	list, err := h.store.ListMine(r.Context(), userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"trails": list})
}

func (h *MineHandler) create(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	start := time.Now()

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
	hasGPXElevations := elevations != nil
	if elevations == nil {
		t0 := time.Now()
		if elevations, err = h.elevations.Elevations(r.Context(), points); err != nil {
			slog.Error("import GPX : altimétrie indisponible",
				"points", len(points), "durée", time.Since(t0).Round(time.Millisecond), "err", err)
			writeError(w, http.StatusBadGateway, "elevation_unavailable",
				"altimétrie indisponible — réessayez ou fournissez un GPX avec altitudes")
			return
		}
		slog.Info("import GPX : altimétrie récupérée",
			"points", len(points), "durée", time.Since(t0).Round(time.Millisecond))
	}

	// La trace entre au catalogue en privé (owner_id = utilisateur) : mêmes
	// données qu'un sentier classique, mais visible de son seul propriétaire
	// tant qu'il ne la publie pas.
	name := trailName(req.Name, req.GPX)
	enriched := enrich(points, elevations)
	detail, err := h.store.InsertManual(r.Context(), ManualTrail{
		Name:             name,
		Ref:              strings.TrimSpace(req.Ref),
		Description:      strings.TrimSpace(req.Description),
		Slug:             adminSlug(name),
		Points:           points,
		Enrichment:       enriched,
		OwnerID:          &userID,
		Visibility:       "private",
		EnrichmentStatus: "pending",
	})
	if err != nil {
		slog.Error("import GPX : insertion impossible", "nom", name, "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "importation impossible")
		return
	}

	// Enrichissement sur tracé rééchantillonné à 100 m, comme recompute et
	// cmd/backfill-spots : bbox identique, mais boucles de proximité et calcul
	// de pente bien plus légers que sur les milliers de points bruts du GPX.
	samples, sampleDists := seed.Resample(points, recomputeStepM)
	sampleElevs := make([]float64, len(samples))
	for i, d := range sampleDists {
		sampleElevs[i] = seed.ElevationAt(enriched.Profile, d)
	}
	// Enrichissement en tâche de fond : les services amont publics (miroirs
	// Overpass, WFS Géoplateforme) mettent parfois 10-30 s à répondre, voire
	// échouent — bloquer la requête d'import là-dessus rendait l'upload
	// interminable. On répond 201 tout de suite
	// (enrichmentStatus "pending"), la fiche suit l'avancement par polling.
	go h.enrichInBackground(detail.ID, detail.Slug, samples, sampleDists, sampleElevs)

	slog.Info("import GPX : trace créée",
		"slug", detail.Slug, "points", len(points), "altitudesGPX", hasGPXElevations,
		"durée", time.Since(start).Round(time.Millisecond))

	// Réponse composée des données déjà en main : relire la base juste après
	// l'écriture a produit des 500 en prod alors que la trace était bien créée
	// (l'utilisateur réessayait et créait des doublons).
	writeJSON(w, http.StatusCreated, MineDetail{Detail: detail, BivouacSpots: []BivouacSpot{}, Pois: []TrailPoi{}})
}

// enrichInBackground calcule spots bivouac et POI eau/camp d'une trace tout
// juste importée, hors du chemin de la requête, puis pose le statut final.
// Le contexte est détaché (la réponse 201 est déjà partie) et dépasse le
// budget amont (Overpass, WFS Géoplateforme) pour que les écritures DB ne
// soient jamais coupées.
func (h *MineHandler) enrichInBackground(trailID, slug string, points []seed.Point, dists, elevations []float64) {
	ctx, cancel := context.WithTimeout(context.Background(), enrichBackgroundTimeout+10*time.Second)
	defer cancel()

	// Trace neuve : rien à préserver, on écrit les listes telles quelles
	// (vides si l'amont a échoué ; statut "failed" seulement si le fetch POI,
	// WFS Géoplateforme, a échoué — la fiche proposera « Recalculer »).
	spots, pois, poiErr := h.computeEnrichment(ctx, slug, points, dists, elevations, enrichBackgroundTimeout)
	if err := h.store.ReplaceBivouacSpots(ctx, trailID, spots); err != nil {
		slog.Error("import GPX : spots bivouac non enregistrés", "slug", slug, "err", err)
	}
	if err := h.store.ReplacePois(ctx, trailID, pois); err != nil {
		slog.Error("import GPX : POI non enregistrés", "slug", slug, "err", err)
	}
	status := "done"
	if poiErr != nil {
		status = "failed"
	}
	if err := h.store.SetEnrichmentStatus(ctx, trailID, status); err != nil {
		slog.Error("import GPX : statut d'enrichissement non enregistré", "slug", slug, "err", err)
	}
	slog.Info("import GPX : enrichissement terminé",
		"slug", slug, "statut", status, "spots", len(spots), "pois", len(pois))
	if h.enrichDone != nil {
		h.enrichDone(slug)
	}
}

// computeEnrichment lance en parallèle les deux requêtes amont (cours d'eau
// via Overpass pour les bivouacs, POI eau/camp via le WFS Géoplateforme),
// bornées ensemble par budget : en séquence, la première pouvait épuiser le
// budget et priver la seconde (points d'eau vides en prod). Best effort — les
// échecs sont loggués et laissent des listes vides, jamais d'erreur bloquante.
// poiErr distingue « fetch POI en échec » (l'appelant peut préserver les POI
// stockés) d'un résultat réellement vide. Les listes renvoyées ne sont jamais
// nulles.
func (h *MineHandler) computeEnrichment(ctx context.Context, slug string,
	points []seed.Point, dists, elevations []float64, budget time.Duration) (spots []BivouacSpot, pois []TrailPoi, poiErr error) {

	enrichCtx, cancel := context.WithTimeout(ctx, budget)
	defer cancel()

	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		t0 := time.Now()
		var err error
		spots, err = ComputeBivouacSpots(enrichCtx, h.waterways, points, dists, elevations)
		if err != nil {
			slog.Warn("enrichissement : cours d'eau indisponibles, bivouacs sans critère eau",
				"slug", slug, "durée", time.Since(t0).Round(time.Millisecond), "err", err)
			return
		}
		slog.Info("enrichissement : bivouacs calculés",
			"slug", slug, "spots", len(spots), "durée", time.Since(t0).Round(time.Millisecond))
	}()
	go func() {
		defer wg.Done()
		t0 := time.Now()
		pois, poiErr = ComputeTrailPois(enrichCtx, h.pois, points, dists)
		if poiErr != nil {
			slog.Warn("enrichissement : POI eau/camp indisponibles",
				"slug", slug, "durée", time.Since(t0).Round(time.Millisecond), "err", poiErr)
			return
		}
		slog.Info("enrichissement : POI eau/camp calculés",
			"slug", slug, "pois", len(pois), "durée", time.Since(t0).Round(time.Millisecond))
	}()
	wg.Wait()

	if spots == nil {
		spots = []BivouacSpot{}
	}
	if pois == nil {
		pois = []TrailPoi{}
	}
	return spots, pois, poiErr
}

func (h *MineHandler) get(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	detail, err := h.mineDetail(r.Context(), userID, chi.URLParam(r, "trailID"))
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

// patch met à jour une trace du propriétaire — surtout sa visibilité
// (publier / repasser en privé).
func (h *MineHandler) patch(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	id := chi.URLParam(r, "trailID")
	var req struct {
		Visibility  *string `json:"visibility"`
		Name        *string `json:"name"`
		Ref         *string `json:"ref"`
		Description *string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if req.Visibility != nil && *req.Visibility != "public" && *req.Visibility != "private" {
		writeError(w, http.StatusBadRequest, "invalid_visibility", "visibility attend « public » ou « private »")
		return
	}
	err := h.store.UpdateMine(r.Context(), userID, id, MinePatch{
		Visibility:  req.Visibility,
		Name:        req.Name,
		Ref:         req.Ref,
		Description: req.Description,
	})
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "mise à jour impossible")
		return
	}
	detail, err := h.mineDetail(r.Context(), userID, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (h *MineHandler) delete(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.SoftDeleteMine(r.Context(), userID, chi.URLParam(r, "trailID"))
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
	detail, err := h.store.GetMine(r.Context(), userID, chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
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

// recomputeStepM : pas de rééchantillonnage du tracé pour le recalcul (100 m,
// comme cmd/backfill-spots).
const recomputeStepM = 100

// recompute relance le calcul des suggestions de bivouac et des POI eau/camp
// d'une trace, à partir du tracé et du profil déjà stockés — utile quand
// l'enrichissement initial a échoué (amont — Overpass ou WFS Géoplateforme —
// indisponible à l'import).
func (h *MineHandler) recompute(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	id := chi.URLParam(r, "trailID")
	trail, err := h.store.GetMine(r.Context(), userID, id)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "trace introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}

	line := geometryToPoints(trail.GeometryGeoJSON)
	if len(line) < 2 || len(trail.ElevationProfile) == 0 {
		// Rien à recalculer (trace dégénérée) : renvoyer l'état stocké.
		full, err := h.mineDetail(r.Context(), userID, id)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
			return
		}
		writeJSON(w, http.StatusOK, full)
		return
	}

	points, dists := seed.Resample(line, recomputeStepM)
	elevations := make([]float64, len(points))
	for i, d := range dists {
		elevations[i] = seed.ElevationAt(trail.ElevationProfile, d)
	}
	// L'écriture DB utilise le contexte de requête (non annulé) pour ne pas
	// échouer si l'amont a épuisé le budget de computeEnrichment.
	spots, pois, poiErr := h.computeEnrichment(r.Context(), trail.Slug, points, dists, elevations, enrichTimeout)
	if err := h.store.ReplaceBivouacSpots(r.Context(), trail.ID, spots); err != nil {
		slog.Error("recalcul : spots bivouac non enregistrés", "slug", trail.Slug, "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "recalcul impossible")
		return
	}
	if poiErr == nil {
		if err := h.store.ReplacePois(r.Context(), trail.ID, pois); err != nil {
			slog.Error("recalcul : POI non enregistrés", "slug", trail.Slug, "err", err)
			writeError(w, http.StatusInternalServerError, "internal", "recalcul impossible")
			return
		}
	} else if stored, err := h.store.ListPois(r.Context(), trail.Slug, userID); err == nil {
		// POI amont indisponibles : comme cmd/backfill-spots, on conserve les
		// POI déjà stockés plutôt que de les effacer pour une panne passagère —
		// et on renvoie l'état réel à l'app.
		pois = stored
	}

	// Statut final : "failed" seulement si le fetch POI a échoué — la fiche
	// garde alors le bouton « Recalculer » en évidence.
	status := "done"
	if poiErr != nil {
		status = "failed"
	}
	if err := h.store.SetEnrichmentStatus(r.Context(), trail.ID, status); err != nil {
		slog.Error("recalcul : statut d'enrichissement non enregistré", "slug", trail.Slug, "err", err)
	}
	trail.EnrichmentStatus = status

	// Réponse composée des données déjà en main (voir create) — sauf les
	// spots, relus filtrés : le calcul brut peut en poser en zone interdite,
	// la lecture les écarte et marque ceux en zone réglementée.
	if filtres, err := h.store.ListBivouacSpots(r.Context(), trail.Slug, userID); err == nil {
		spots = filtres
	}
	writeJSON(w, http.StatusOK, MineDetail{Detail: trail, BivouacSpots: spots, Pois: pois})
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
