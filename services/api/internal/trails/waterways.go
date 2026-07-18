package trails

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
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
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 60 * time.Second}
	}

	query := fmt.Sprintf(
		`[out:json][timeout:45];way["waterway"~"^(river|stream|canal)$"](%f,%f,%f,%f);out geom;`,
		minLat, minLng, maxLat, maxLng)
	// L'étiquette Overpass exige un User-Agent identifiable.
	body, err := overpassPost(ctx, client, f.BaseURL, query, "EnPleinAir-api/0.1 (bivouac spots)")
	if err != nil {
		return nil, err
	}

	var out struct {
		Elements []struct {
			Geometry []struct {
				Lat float64 `json:"lat"`
				Lon float64 `json:"lon"`
			} `json:"geometry"`
		} `json:"elements"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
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
// tracé : charge les cours d'eau de la zone puis propose des spots plats, ni
// trop proches ni trop loin de l'eau. Best effort : si le fetch des cours
// d'eau échoue, les spots sont quand même proposés avec le critère eau
// dégradé (waterDistM absent) — et l'erreur remonte pour que l'appelant
// puisse la logguer.
func ComputeBivouacSpots(ctx context.Context, fetcher WaterwayFetcher,
	points []seed.Point, dists, elevations []float64) ([]BivouacSpot, error) {

	if len(points) == 0 {
		return nil, nil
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
	var fetchErr error
	if fetcher != nil {
		lines, err := fetcher.Waterways(ctx,
			minLat-margin, minLng-margin, maxLat+margin, maxLng+margin)
		if err != nil {
			fetchErr = err
		} else {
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
	return spots, fetchErr
}
