package trails

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"enpleinair/api/internal/seed"
)

// WaterwayFetcher charge les cours d'eau d'une zone — utilisé pour écarter
// les emplacements de bivouac trop proches de l'eau.
type WaterwayFetcher interface {
	Waterways(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error)
}

// OverpassWaterways interroge l'API Overpass (rivières, torrents, canaux).
type OverpassWaterways struct {
	Client  *http.Client
	BaseURL string
}

func (f *OverpassWaterways) Waterways(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error) {
	baseURL := f.BaseURL
	if baseURL == "" {
		baseURL = "https://overpass-api.de/api/interpreter"
	}
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 60 * time.Second}
	}

	query := fmt.Sprintf(
		`[out:json][timeout:45];way["waterway"~"^(river|stream|canal)$"](%f,%f,%f,%f);out geom;`,
		minLat, minLng, maxLat, maxLng)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL,
		strings.NewReader(url.Values{"data": {query}}.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	// L'étiquette Overpass exige un User-Agent identifiable.
	req.Header.Set("User-Agent", "EnPleinAir-api/0.1 (bivouac spots)")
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
			Geometry []struct {
				Lat float64 `json:"lat"`
				Lon float64 `json:"lon"`
			} `json:"geometry"`
		} `json:"elements"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	lines := make([][]seed.Point, 0, len(out.Elements))
	for _, el := range out.Elements {
		if len(el.Geometry) == 0 {
			continue
		}
		line := make([]seed.Point, len(el.Geometry))
		for i, g := range el.Geometry {
			line[i] = seed.Point{Lat: g.Lat, Lng: g.Lon}
		}
		lines = append(lines, line)
	}
	return lines, nil
}

// ComputeBivouacSpots exécute l'analyse « emplacements standardisés » d'un
// tracé : charge les cours d'eau de la zone (best effort — nil en cas
// d'échec) puis propose des spots plats, ni trop proches ni trop loin de
// l'eau. Retourne les spots au format API.
func ComputeBivouacSpots(ctx context.Context, fetcher WaterwayFetcher,
	points []seed.Point, dists, elevations []float64) []BivouacSpot {

	if len(points) == 0 {
		return nil
	}
	minLat, maxLat := points[0].Lat, points[0].Lat
	minLng, maxLng := points[0].Lng, points[0].Lng
	for _, p := range points[1:] {
		minLat, maxLat = min(minLat, p.Lat), max(maxLat, p.Lat)
		minLng, maxLng = min(minLng, p.Lng), max(maxLng, p.Lng)
	}
	// Marge ~500 m pour capter les cours d'eau voisins du tracé.
	const margin = 0.005
	var waterways [][]seed.Point
	if fetcher != nil {
		if lines, err := fetcher.Waterways(ctx,
			minLat-margin, minLng-margin, maxLat+margin, maxLng+margin); err == nil {
			waterways = lines
		}
	}

	suggested := seed.SuggestBivouacSpots(points, dists, elevations, waterways)
	spots := make([]BivouacSpot, 0, len(suggested))
	for _, s := range suggested {
		spot := BivouacSpot{
			Lat:    s.Point.Lat,
			Lng:    s.Point.Lng,
			AlongM: int(s.AlongM),
			Score:  s.Score,
		}
		elev := int(s.ElevationM)
		slope := s.SlopePct
		spot.ElevationM = &elev
		spot.SlopePct = &slope
		if s.WaterDistM >= 0 {
			water := int(s.WaterDistM)
			spot.WaterDistM = &water
		}
		spots = append(spots, spot)
	}
	return spots
}
