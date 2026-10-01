// Package geocode proxifie le géocodage IGN Géoplateforme (data.geopf.fr,
// sans clé) : il résout communes, lieux-dits et POI en coordonnées pour le
// filtre « par lieu » des clients, sans exposer l'amont ni son format.
package geocode

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// DefaultBaseURL est l'endpoint public du géocodage Géoplateforme.
const DefaultBaseURL = "https://data.geopf.fr/geocodage/search"

// Place est un lieu résolu, prêt pour la liste de suggestions des clients.
type Place struct {
	Label string  `json:"label"`
	Lat   float64 `json:"lat"`
	Lng   float64 `json:"lng"`
	// Context désambiguïse les homonymes (« Dieulefit, 26 » pour le
	// lieu-dit Chamonix de la Drôme).
	Context *string `json:"context,omitempty"`
}

// Fetcher résout une requête texte en lieux (fake dans les tests).
type Fetcher interface {
	Search(ctx context.Context, q string, limit int) ([]Place, error)
}

// IGN interroge l'index « poi » du géocodage Géoplateforme : communes,
// lieux-dits habités, POI naturels — l'échelle utile pour de la rando,
// contrairement à l'index « address » (adresses postales).
type IGN struct {
	Client         *http.Client // nil = client avec timeout 5 s
	BaseURL        string       // vide = DefaultBaseURL
	CommunesWFSURL string       // vide = DefaultCommunesWFSURL (cf. CommuneAt)
}

func (f *IGN) Search(ctx context.Context, q string, limit int) ([]Place, error) {
	base := f.BaseURL
	if base == "" {
		base = DefaultBaseURL
	}
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 5 * time.Second}
	}

	endpoint := fmt.Sprintf("%s?q=%s&index=poi&limit=%d", base, url.QueryEscape(q), limit)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "EnPleinAir-api/0.1 (geocodage)")
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("géoplateforme injoignable : %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
		return nil, fmt.Errorf("géoplateforme : statut %d : %s", resp.StatusCode, body)
	}

	// Champs utiles de la FeatureCollection. L'index poi renvoie
	// toponym/city[]/depcode[] ; label/context sont le repli si l'amont
	// bascule un jour sur l'index address.
	var out struct {
		Features []struct {
			Geometry struct {
				Coordinates []float64 `json:"coordinates"` // [lng, lat]
			} `json:"geometry"`
			Properties struct {
				Toponym string   `json:"toponym"`
				City    []string `json:"city"`
				Depcode []string `json:"depcode"`
				Label   string   `json:"label"`
				Context string   `json:"context"`
			} `json:"properties"`
		} `json:"features"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("géoplateforme : réponse illisible : %w", err)
	}

	places := []Place{}
	for _, feat := range out.Features {
		if len(feat.Geometry.Coordinates) < 2 {
			continue
		}
		label := feat.Properties.Toponym
		if label == "" {
			label = feat.Properties.Label
		}
		if label == "" {
			continue
		}
		place := Place{
			Label: label,
			Lng:   feat.Geometry.Coordinates[0],
			Lat:   feat.Geometry.Coordinates[1],
		}
		var parts []string
		if len(feat.Properties.City) > 0 && feat.Properties.City[0] != "" &&
			feat.Properties.City[0] != label {
			parts = append(parts, feat.Properties.City[0])
		}
		if len(feat.Properties.Depcode) > 0 && feat.Properties.Depcode[0] != "" {
			parts = append(parts, feat.Properties.Depcode[0])
		}
		context := strings.Join(parts, ", ")
		if context == "" {
			context = feat.Properties.Context
		}
		if context != "" {
			place.Context = &context
		}
		places = append(places, place)
	}
	return places, nil
}

type Handler struct {
	fetcher Fetcher
}

func NewHandler(f Fetcher) *Handler { return &Handler{fetcher: f} }

const maxPlaces = 5

// HandleSearch est le handler HTTP : GET /v1/geocode?q=&limit=.
func (h *Handler) HandleSearch(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		writeError(w, http.StatusBadRequest, "invalid_query", "q est requise")
		return
	}
	limit := maxPlaces
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil {
			limit = min(max(v, 1), maxPlaces)
		}
	}
	places, err := h.fetcher.Search(r.Context(), q, limit)
	if err != nil {
		// Jamais `q` : c'est le texte tapé par l'utilisateur, donc une donnée
		// personnelle. Sa longueur suffit à distinguer une requête absurde
		// d'une panne amont.
		slog.Error("géocodage amont indisponible", "err", err, "longueur_q", len(q))
		writeError(w, http.StatusBadGateway, "geocode_unavailable", "géocodage indisponible")
		return
	}
	if places == nil {
		places = []Place{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"places": places})
}

func writeJSON(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, code int, errCode, message string) {
	writeJSON(w, code, map[string]string{"code": errCode, "message": message})
}
