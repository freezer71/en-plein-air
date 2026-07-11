package trails

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/seed"
)

// TrailPoi est un point d'intérêt OSM proche du tracé : point d'eau
// (fontaine, source, robinet) ou aire de bivouac/camping officielle.
type TrailPoi struct {
	Kind   string  `json:"kind"` // water | camp
	Lat    float64 `json:"lat"`
	Lng    float64 `json:"lng"`
	AlongM int     `json:"alongM"`
	Name   *string `json:"name,omitempty"`
	// Eau uniquement : true = potable explicite, false = non potable
	// taggée, nil = source sans information (à traiter par défaut).
	Potable *bool `json:"potable,omitempty"`
}

// OsmPoi est un POI brut renvoyé par le fetcher (avant association au tracé).
type OsmPoi struct {
	Kind    string
	Lat     float64
	Lng     float64
	Name    string
	Potable *bool
	OsmID   int64
}

// PoiFetcher charge les POI eau/bivouac d'une zone.
type PoiFetcher interface {
	Pois(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([]OsmPoi, error)
}

// OverpassPois interroge l'API Overpass (même étiquette que OverpassWaterways).
type OverpassPois struct {
	Client  *http.Client
	BaseURL string
}

func (f *OverpassPois) Pois(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([]OsmPoi, error) {
	baseURL := f.BaseURL
	if baseURL == "" {
		baseURL = "https://overpass-api.de/api/interpreter"
	}
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 60 * time.Second}
	}

	bbox := fmt.Sprintf("(%f,%f,%f,%f)", minLat, minLng, maxLat, maxLng)
	query := `[out:json][timeout:45];(` +
		`node["amenity"="drinking_water"]` + bbox + `;` +
		`node["natural"="spring"]` + bbox + `;` +
		`node["man_made"~"^(water_tap|water_point)$"]` + bbox + `;` +
		`nwr["tourism"="camp_site"]` + bbox + `;` +
		`);out center;`
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL,
		strings.NewReader(url.Values{"data": {query}}.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "EnPleinAir-api/0.1 (points d'eau)")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
		return nil, fmt.Errorf("overpass : statut %d : %s", resp.StatusCode, body)
	}

	var out struct {
		Elements []struct {
			ID     int64             `json:"id"`
			Lat    float64           `json:"lat"`
			Lon    float64           `json:"lon"`
			Center *struct{ Lat, Lon float64 } `json:"center"`
			Tags   map[string]string `json:"tags"`
		} `json:"elements"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}

	pois := make([]OsmPoi, 0, len(out.Elements))
	for _, el := range out.Elements {
		lat, lng := el.Lat, el.Lon
		if el.Center != nil {
			lat, lng = el.Center.Lat, el.Center.Lon
		}
		if lat == 0 && lng == 0 {
			continue
		}
		tags := el.Tags
		poi := OsmPoi{Lat: lat, Lng: lng, Name: tags["name"], OsmID: el.ID}
		switch {
		case tags["tourism"] == "camp_site":
			poi.Kind = "camp"
		case tags["amenity"] == "drinking_water",
			tags["man_made"] == "water_tap",
			tags["man_made"] == "water_point":
			poi.Kind = "water"
			potable := tags["drinking_water"] != "no"
			poi.Potable = &potable
		case tags["natural"] == "spring":
			poi.Kind = "water"
			switch tags["drinking_water"] {
			case "yes":
				v := true
				poi.Potable = &v
			case "no":
				v := false
				poi.Potable = &v
			}
		default:
			continue
		}
		pois = append(pois, poi)
	}
	return pois, nil
}

// Distance max entre un POI et le tracé pour être retenu.
const poiMaxDistM = 200

// ComputeTrailPois charge les POI de la zone du tracé (best effort — nil en
// cas d'échec ou sans fetcher) et retient ceux à moins de 200 m, associés à
// leur distance le long du tracé, triés du départ vers l'arrivée.
func ComputeTrailPois(ctx context.Context, fetcher PoiFetcher,
	points []seed.Point, dists []float64) []TrailPoi {

	if fetcher == nil || len(points) == 0 || len(points) != len(dists) {
		return nil
	}
	minLat, maxLat := points[0].Lat, points[0].Lat
	minLng, maxLng := points[0].Lng, points[0].Lng
	for _, p := range points[1:] {
		minLat, maxLat = min(minLat, p.Lat), max(maxLat, p.Lat)
		minLng, maxLng = min(minLng, p.Lng), max(maxLng, p.Lng)
	}
	// Marge ~300 m autour de l'emprise du tracé.
	const margin = 0.003
	raw, err := fetcher.Pois(ctx, minLat-margin, minLng-margin, maxLat+margin, maxLng+margin)
	if err != nil {
		return nil
	}

	out := []TrailPoi{}
	for _, poi := range raw {
		p := seed.Point{Lat: poi.Lat, Lng: poi.Lng}
		best, along := -1.0, 0.0
		for i, tp := range points {
			d := seed.HaversineM(p, tp)
			if best < 0 || d < best {
				best, along = d, dists[i]
			}
		}
		if best < 0 || best > poiMaxDistM {
			continue
		}
		item := TrailPoi{
			Kind:    poi.Kind,
			Lat:     poi.Lat,
			Lng:     poi.Lng,
			AlongM:  int(along),
			Potable: poi.Potable,
		}
		if poi.Name != "" {
			name := poi.Name
			item.Name = &name
		}
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].AlongM < out[j].AlongM })
	return out
}

// --- Store ---

func (s *PgStore) ListPois(ctx context.Context, slug string) ([]TrailPoi, error) {
	if err := s.trailExists(ctx, slug); err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT p.kind, ST_Y(p.geom), ST_X(p.geom), p.along_m, p.name, p.potable
		FROM trail_pois p JOIN trails t ON t.id = p.trail_id
		WHERE t.slug = $1
		ORDER BY p.along_m`,
		slug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []TrailPoi{}
	for rows.Next() {
		var p TrailPoi
		if err := rows.Scan(&p.Kind, &p.Lat, &p.Lng, &p.AlongM, &p.Name, &p.Potable); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ReplacePois remplace les POI d'un sentier (recalcul à l'import).
func (s *PgStore) ReplacePois(ctx context.Context, trailID string, pois []TrailPoi) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `DELETE FROM trail_pois WHERE trail_id = $1`, trailID); err != nil {
		return err
	}
	for _, p := range pois {
		if _, err := tx.Exec(ctx, `
			INSERT INTO trail_pois (trail_id, kind, potable, name, geom, along_m)
			VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326), $7)`,
			trailID, p.Kind, p.Potable, p.Name, p.Lng, p.Lat, p.AlongM); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// --- Handler ---

func (h *Handler) listPois(w http.ResponseWriter, r *http.Request) {
	pois, err := h.store.ListPois(r.Context(), chi.URLParam(r, "slug"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"pois": pois})
}
