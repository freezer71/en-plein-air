package trails

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/seed"
)

// ElevationFetcher complète l'altimétrie quand le GPX n'en contient pas.
type ElevationFetcher interface {
	Elevations(ctx context.Context, points []seed.Point) ([]float64, error)
}

// OpenMeteoElevations est l'implémentation par défaut (API gratuite,
// lots de 100 points).
type OpenMeteoElevations struct {
	Client  *http.Client
	BaseURL string
}

func (f *OpenMeteoElevations) Elevations(ctx context.Context, points []seed.Point) ([]float64, error) {
	baseURL := f.BaseURL
	if baseURL == "" {
		baseURL = "https://api.open-meteo.com/v1/elevation"
	}
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	out := make([]float64, 0, len(points))
	for start := 0; start < len(points); start += 100 {
		end := min(start+100, len(points))
		lats := make([]string, 0, end-start)
		lngs := make([]string, 0, end-start)
		for _, p := range points[start:end] {
			lats = append(lats, fmt.Sprintf("%.6f", p.Lat))
			lngs = append(lngs, fmt.Sprintf("%.6f", p.Lng))
		}
		url := fmt.Sprintf("%s?latitude=%s&longitude=%s",
			baseURL, strings.Join(lats, ","), strings.Join(lngs, ","))
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			return nil, err
		}
		resp, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		var body struct {
			Elevation []float64 `json:"elevation"`
		}
		err = json.NewDecoder(resp.Body).Decode(&body)
		resp.Body.Close()
		if err != nil || len(body.Elevation) != end-start {
			return nil, fmt.Errorf("réponse elevation invalide : %v", err)
		}
		out = append(out, body.Elevation...)
	}
	return out, nil
}

// AdminHandler expose la gestion du catalogue, réservée au rôle admin.
type AdminHandler struct {
	store      *PgStore
	elevations ElevationFetcher
	waterways  WaterwayFetcher
	pois       PoiFetcher
}

func NewAdminHandler(store *PgStore, elevations ElevationFetcher, waterways WaterwayFetcher) *AdminHandler {
	if elevations == nil {
		elevations = &OpenMeteoElevations{}
	}
	if waterways == nil {
		waterways = &OverpassWaterways{}
	}
	return &AdminHandler{
		store:      store,
		elevations: elevations,
		waterways:  waterways,
		pois:       &GeoplateformePois{},
	}
}

func (h *AdminHandler) Mount(r chi.Router, requireAuth, requireAdmin func(http.Handler) http.Handler) {
	r.Group(func(r chi.Router) {
		r.Use(requireAuth, requireAdmin)
		r.Get("/admin/trails", h.listTrails)
		r.Post("/admin/trails", h.create)
		r.Patch("/admin/trails/{trailID}", h.update)
		r.Delete("/admin/trails/{trailID}", h.delete)
		r.Get("/admin/reports", h.listReports)
		r.Patch("/admin/reports/{reportID}", h.updateReport)
	})
}

// Bornes des listes d'administration (contenus et file de modération),
// alignées sur le catalogue.
const (
	adminLimitDefault = 50
	adminLimitMax     = 100
)

var reportStatuses = map[string]bool{
	"open": true, "resolved": true, "rejected": true, "all": true,
}

var (
	adminSources      = map[string]bool{"catalogue": true, "utilisateurs": true, "all": true}
	adminVisibilities = map[string]bool{"public": true, "private": true, "all": true}
	adminUUIDRe       = regexp.MustCompile(
		`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

// parseAdminPaging lit limit/offset selon la convention commune : limit borné
// silencieusement à adminLimitMax, offset positif ou nul. Renvoie ok=false
// après avoir écrit l'erreur.
func parseAdminPaging(w http.ResponseWriter, q url.Values) (limit, offset int, ok bool) {
	limit = adminLimitDefault
	if raw := q.Get("limit"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 {
			writeError(w, http.StatusBadRequest, "invalid_limit", "limit attend un entier positif")
			return 0, 0, false
		}
		limit = min(v, adminLimitMax)
	}
	if raw := q.Get("offset"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 0 {
			writeError(w, http.StatusBadRequest, "invalid_offset", "offset attend un entier positif ou nul")
			return 0, 0, false
		}
		offset = v
	}
	return limit, offset, true
}

// listTrails : vue d'administration du contenu, catalogue et traces
// d'utilisateurs confondus mais distinguables par le filtre « source ».
func (h *AdminHandler) listTrails(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()

	source := q.Get("source")
	if source == "" {
		source = "all"
	}
	if !adminSources[source] {
		writeError(w, http.StatusBadRequest, "invalid_source",
			"source attend « catalogue », « utilisateurs » ou « all »")
		return
	}

	visibility := q.Get("visibility")
	if visibility == "" {
		visibility = "all"
	}
	if !adminVisibilities[visibility] {
		writeError(w, http.StatusBadRequest, "invalid_visibility",
			"visibility attend « public », « private » ou « all »")
		return
	}

	// Un ownerId malformé atteindrait la base en erreur de cast : on le refuse
	// ici, comme une requête invalide et non comme une panne interne.
	ownerID := strings.TrimSpace(q.Get("ownerId"))
	if ownerID != "" && !adminUUIDRe.MatchString(ownerID) {
		writeError(w, http.StatusBadRequest, "invalid_owner", "ownerId attend un identifiant valide")
		return
	}

	limit, offset, ok := parseAdminPaging(w, q)
	if !ok {
		return
	}

	list, err := h.store.ListAdminTrails(r.Context(), AdminTrailFilters{
		Source:     source,
		Visibility: visibility,
		OwnerID:    ownerID,
		Q:          strings.TrimSpace(q.Get("q")),
		Limit:      limit,
		Offset:     offset,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	var next *int
	if len(list) == limit {
		v := offset + len(list)
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"trails": list, "nextOffset": next})
}

// listReports : file de modération, paginée comme le catalogue (offset/limit,
// nextOffset sur page pleine, jamais de COUNT global).
func (h *AdminHandler) listReports(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()

	status := q.Get("status")
	if status == "" {
		status = "open"
	}
	if !reportStatuses[status] {
		writeError(w, http.StatusBadRequest, "invalid_status",
			"status attend « open », « resolved », « rejected » ou « all »")
		return
	}

	limit, offset, ok := parseAdminPaging(w, q)
	if !ok {
		return
	}

	list, err := h.store.ListReports(r.Context(), status, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	var next *int
	if len(list) == limit {
		v := offset + len(list)
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"reports": list, "nextOffset": next})
}

// updateReport clôt un signalement. La suppression du sentier visé, elle, passe
// par DELETE /admin/trails/{trailID} — deux gestes distincts et traçables.
func (h *AdminHandler) updateReport(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Status string `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if req.Status != "resolved" && req.Status != "rejected" {
		writeError(w, http.StatusBadRequest, "invalid_status",
			"status attend « resolved » ou « rejected »")
		return
	}

	err := h.store.UpdateReportStatus(r.Context(), chi.URLParam(r, "reportID"), req.Status)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "signalement introuvable ou déjà clos")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

const hysteresisM = 10

// validateLevels vérifie les bornes des niveaux de technicité et de risque
// (1 à 5, comme le CHECK en base) avant d'atteindre la DB : sans cela une
// valeur hors bornes violerait la contrainte et remonterait en 500 au lieu du
// 400 attendu. Renvoie (code, message, ok=false) sur violation.
func validateLevels(technicity, risk *int) (string, string, bool) {
	if technicity != nil && (*technicity < 1 || *technicity > 5) {
		return "invalid_technicity", "technicityLevel attend un entier entre 1 et 5", false
	}
	if risk != nil && (*risk < 1 || *risk > 5) {
		return "invalid_risk", "riskLevel attend un entier entre 1 et 5", false
	}
	return "", "", true
}

func (h *AdminHandler) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name            string `json:"name"`
		Ref             string `json:"ref"`
		Description     string `json:"description"`
		GPX             string `json:"gpx"`
		TechnicityLevel *int   `json:"technicityLevel"`
		RiskLevel       *int   `json:"riskLevel"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, gpxMax)
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "fichier GPX trop volumineux")
			return
		}
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if strings.TrimSpace(req.Name) == "" {
		writeError(w, http.StatusBadRequest, "missing_name", "le nom est obligatoire")
		return
	}
	if code, msg, ok := validateLevels(req.TechnicityLevel, req.RiskLevel); !ok {
		writeError(w, http.StatusBadRequest, code, msg)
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
	detail, err := h.store.InsertManual(r.Context(), ManualTrail{
		Name:            strings.TrimSpace(req.Name),
		Ref:             strings.TrimSpace(req.Ref),
		Description:     strings.TrimSpace(req.Description),
		Slug:            adminSlug(req.Name),
		Points:          points,
		TechnicityLevel: req.TechnicityLevel,
		RiskLevel:       req.RiskLevel,
		Enrichment:      enriched,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "création impossible")
		return
	}

	// Suggestions de bivouac + POI eau/camp : enrichissement best effort —
	// un échec ne doit pas faire échouer la création du sentier.
	spots, err := ComputeBivouacSpots(r.Context(), h.waterways, points, enriched.Dists, elevations)
	if err != nil {
		slog.Warn("création admin : cours d'eau indisponibles, bivouacs sans critère eau",
			"slug", detail.Slug, "err", err)
	}
	if err := h.store.ReplaceBivouacSpots(r.Context(), detail.ID, spots); err != nil {
		slog.Error("spots bivouac non enregistrés", "slug", detail.Slug, "err", err)
	}
	pois, err := ComputeTrailPois(r.Context(), h.pois, points, enriched.Dists)
	if err != nil {
		slog.Warn("création admin : POI eau/camp indisponibles", "slug", detail.Slug, "err", err)
	}
	if err := h.store.ReplacePois(r.Context(), detail.ID, pois); err != nil {
		slog.Error("POI non enregistrés", "slug", detail.Slug, "err", err)
	}

	writeJSON(w, http.StatusCreated, detail)
}

func (h *AdminHandler) update(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name            *string `json:"name"`
		Ref             *string `json:"ref"`
		Description     *string `json:"description"`
		TechnicityLevel *int    `json:"technicityLevel"`
		RiskLevel       *int    `json:"riskLevel"`
		Visibility      *string `json:"visibility"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if code, msg, ok := validateLevels(req.TechnicityLevel, req.RiskLevel); !ok {
		writeError(w, http.StatusBadRequest, code, msg)
		return
	}
	if req.Visibility != nil && *req.Visibility != "public" && *req.Visibility != "private" {
		writeError(w, http.StatusBadRequest, "invalid_visibility", "visibility attend « public » ou « private »")
		return
	}
	trailID := chi.URLParam(r, "trailID")
	err := h.store.UpdateTrail(r.Context(), trailID, TrailPatch{
		Name:            req.Name,
		Ref:             req.Ref,
		Description:     req.Description,
		TechnicityLevel: req.TechnicityLevel,
		RiskLevel:       req.RiskLevel,
		Visibility:      req.Visibility,
	})
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "mise à jour impossible")
		return
	}
	// Une dépublication est un geste de modération : on la trace, par uuid
	// seulement (aucune donnée personnelle dans les logs).
	if req.Visibility != nil {
		actor, _ := auth.UserIDFromContext(r.Context())
		slog.Info("admin : visibilité modifiée",
			"sentier", trailID, "visibilite", *req.Visibility, "par", actor)
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (h *AdminHandler) delete(w http.ResponseWriter, r *http.Request) {
	err := h.store.DeleteTrail(r.Context(), chi.URLParam(r, "trailID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "suppression impossible")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Enrichment porte les valeurs calculées depuis la trace.
type Enrichment struct {
	LengthM     int
	AscentM     int
	DescentM    int
	DurationMin int
	EffortLevel int
	Profile     [][2]float64
	// Distances cumulées de chaque point (transitoire, non stocké).
	Dists []float64
}

func enrich(points []seed.Point, elevations []float64) Enrichment {
	length := 0.0
	cumulative := make([]float64, len(points))
	for i := 1; i < len(points); i++ {
		length += seed.HaversineM(points[i-1], points[i])
		cumulative[i] = length
	}
	ascent, descent := seed.AscentDescent(elevations, hysteresisM)

	const profileSize = 100
	step := max(1, len(points)/profileSize)
	profile := make([][2]float64, 0, profileSize+1)
	for i := 0; i < len(points); i += step {
		profile = append(profile, [2]float64{cumulative[i], elevations[i]})
	}
	if (len(points)-1)%step != 0 {
		profile = append(profile, [2]float64{length, elevations[len(points)-1]})
	}

	return Enrichment{
		LengthM:     int(length),
		AscentM:     int(ascent),
		DescentM:    int(descent),
		DurationMin: seed.DurationDIN33466(length, ascent, descent),
		EffortLevel: seed.EffortLevel(length, ascent),
		Profile:     profile,
		Dists:       cumulative,
	}
}

var adminSlugRe = regexp.MustCompile(`[^a-z0-9]+`)

func adminSlug(name string) string {
	s := strings.ToLower(name)
	replacer := strings.NewReplacer(
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"à", "a", "â", "a", "ô", "o", "î", "i", "ï", "i",
		"û", "u", "ù", "u", "ü", "u", "ç", "c", "'", "-",
	)
	s = strings.Trim(adminSlugRe.ReplaceAllString(replacer.Replace(s), "-"), "-")
	suffix := make([]byte, 3)
	_, _ = rand.Read(suffix)
	return fmt.Sprintf("%s-%s", s, hex.EncodeToString(suffix))
}
