package trails

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"time"
)

// geoplateformeWFSURL : WFS public Géoplateforme IGN (BD TOPO V3).
const geoplateformeWFSURL = "https://data.geopf.fr/wfs/ows"

const poisWFSPageSize = 1000

// bdtopoWaterNatures : allowlist des natures BD TOPO retenues comme point
// d'eau (Cascade, Marais, etc. écartés). Valeurs = clés exposées par l'API.
var bdtopoWaterNatures = map[string]string{
	"Fontaine":      "fountain",
	"Source":        "spring",
	"Source captée": "capturedSpring",
}

// GeoplateformePois interroge le WFS Géoplateforme IGN (BD TOPO V3) pour les
// points d'eau (couche detail_hydrographique) et les campings (couche
// zone_d_activite_ou_d_interet).
type GeoplateformePois struct {
	Client  *http.Client // nil = client avec timeout 30 s
	BaseURL string       // vide = EPA_POIS_WFS_URL, sinon défaut Géoplateforme
}

func (f *GeoplateformePois) Pois(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([]RawPoi, error) {
	base := f.BaseURL
	if base == "" {
		base = os.Getenv("EPA_POIS_WFS_URL")
	}
	if base == "" {
		base = geoplateformeWFSURL
	}
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}

	hydro, err := fetchWFSLayer(ctx, client, base, "BDTOPO_V3:detail_hydrographique", minLat, minLng, maxLat, maxLng)
	if err != nil {
		return nil, err
	}
	activites, err := fetchWFSLayer(ctx, client, base, "BDTOPO_V3:zone_d_activite_ou_d_interet", minLat, minLng, maxLat, maxLng)
	if err != nil {
		return nil, err
	}

	pois := make([]RawPoi, 0, len(hydro)+len(activites))
	for _, f := range hydro {
		nature, ok := bdtopoWaterNatures[f.Properties.Nature]
		if !ok {
			continue // Cascade, Marais, nature inconnue ou absente : écartés.
		}
		var coords [2]float64
		if err := json.Unmarshal(f.Geometry.Coordinates, &coords); err != nil {
			continue
		}
		pois = append(pois, RawPoi{
			Kind:   "water",
			Lat:    coords[1],
			Lng:    coords[0],
			Name:   f.Properties.Toponyme,
			Nature: nature,
		})
	}
	for _, f := range activites {
		// Le WFS GeoServer n'accepte pas CQL_FILTER combiné à BBOX : le
		// filtre sur la nature se fait donc côté Go.
		if f.Properties.Nature != "Camping" {
			continue
		}
		pts, err := polygonPoints(f.Geometry.Type, f.Geometry.Coordinates)
		if err != nil || len(pts) == 0 {
			continue
		}
		lat, lng := envelopeCenter(pts)
		pois = append(pois, RawPoi{Kind: "camp", Lat: lat, Lng: lng, Name: f.Properties.Toponyme})
	}
	return pois, nil
}

// wfsFeature est la forme décodée d'une entité BD TOPO, commune aux deux
// couches interrogées ici : géométrie brute (Point pour l'hydrographie,
// Polygon/MultiPolygon pour les zones d'activité) + nature/toponyme.
type wfsFeature struct {
	Geometry struct {
		Type        string          `json:"type"`
		Coordinates json.RawMessage `json:"coordinates"`
	} `json:"geometry"`
	Properties struct {
		Nature   string `json:"nature"`
		Toponyme string `json:"toponyme"`
	} `json:"properties"`
}

// fetchWFSLayer pagine une couche WFS 2.0 (STARTINDEX/COUNT, page incomplète
// = dernière page) et décode chaque page en wfsFeature.
func fetchWFSLayer(ctx context.Context, client *http.Client, base, typeName string, minLat, minLng, maxLat, maxLng float64) ([]wfsFeature, error) {
	var out []wfsFeature
	for start := 0; ; start += poisWFSPageSize {
		body, err := fetchWFSPage(ctx, client, base, typeName, minLat, minLng, maxLat, maxLng, start)
		if err != nil {
			return nil, err
		}
		var page struct {
			Features []wfsFeature `json:"features"`
		}
		if err := json.Unmarshal(body, &page); err != nil {
			return nil, fmt.Errorf("wfs %s : réponse illisible : %w", typeName, err)
		}
		out = append(out, page.Features...)
		if len(page.Features) < poisWFSPageSize {
			return out, nil
		}
		// Politesse amont entre deux pages, comme les imports existants.
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(200 * time.Millisecond):
		}
	}
}

// fetchWFSPage effectue une requête GetFeature paginée sur une couche donnée.
func fetchWFSPage(ctx context.Context, client *http.Client, base, typeName string, minLat, minLng, maxLat, maxLng float64, start int) ([]byte, error) {
	q := url.Values{
		"SERVICE":      {"WFS"},
		"VERSION":      {"2.0.0"},
		"REQUEST":      {"GetFeature"},
		"TYPENAMES":    {typeName},
		"OUTPUTFORMAT": {"application/json"},
		"SRSNAME":      {"EPSG:4326"},
		"BBOX":         {fmt.Sprintf("%f,%f,%f,%f,urn:ogc:def:crs:EPSG::4326", minLat, minLng, maxLat, maxLng)},
		"COUNT":        {fmt.Sprint(poisWFSPageSize)},
		"STARTINDEX":   {fmt.Sprint(start)},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+q.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "EnPleinAir-api/0.1 (points d'eau et campings)")
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("géoplateforme WFS injoignable : %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
		return nil, fmt.Errorf("géoplateforme WFS : statut %d : %s", resp.StatusCode, snippet)
	}
	return io.ReadAll(resp.Body)
}

// polygonPoints aplatit un Polygon ou MultiPolygon GeoJSON en sommets [lng, lat].
func polygonPoints(geomType string, raw json.RawMessage) ([][2]float64, error) {
	switch geomType {
	case "Polygon":
		var rings [][][2]float64
		if err := json.Unmarshal(raw, &rings); err != nil {
			return nil, err
		}
		var pts [][2]float64
		for _, ring := range rings {
			pts = append(pts, ring...)
		}
		return pts, nil
	case "MultiPolygon":
		var polys [][][][2]float64
		if err := json.Unmarshal(raw, &polys); err != nil {
			return nil, err
		}
		var pts [][2]float64
		for _, poly := range polys {
			for _, ring := range poly {
				pts = append(pts, ring...)
			}
		}
		return pts, nil
	default:
		return nil, fmt.Errorf("géométrie inattendue : %s", geomType)
	}
}

// envelopeCenter renvoie le centre (lat, lng) de l'enveloppe (min/max) d'un
// ensemble de sommets [lng, lat] GeoJSON — suffisant pour poser un marqueur.
func envelopeCenter(pts [][2]float64) (lat, lng float64) {
	minLng, maxLng := pts[0][0], pts[0][0]
	minLat, maxLat := pts[0][1], pts[0][1]
	for _, p := range pts[1:] {
		minLng, maxLng = min(minLng, p[0]), max(maxLng, p[0])
		minLat, maxLat = min(minLat, p[1]), max(maxLat, p[1])
	}
	return (minLat + maxLat) / 2, (minLng + maxLng) / 2
}
