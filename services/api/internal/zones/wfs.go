package zones

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

// DefaultBaseURL est le WFS public de la Géoplateforme IGN (sans clé), qui
// diffuse les couches d'espaces protégés PatriNat/INPN.
const DefaultBaseURL = "https://data.geopf.fr/wfs/ows"

// Feature est une entité brute d'une couche PatriNat, prête à classer par
// l'import. Geometry est le GeoJSON amont tel quel (Polygon ou MultiPolygon,
// WGS84) : c'est PostGIS qui le valide et le normalise à l'insertion.
type Feature struct {
	IDMnhn    string
	NomSite   string
	URLFiche  string
	Operateur string
	// ZonePN distingue « Cœur » et « Adhesion » sur la couche des parcs
	// nationaux ; vide sur les autres couches.
	ZonePN   string
	Marin    bool
	Geometry json.RawMessage
}

// Fetcher charge toutes les entités d'une couche WFS (fake dans les tests).
type Fetcher interface {
	FetchLayer(ctx context.Context, typeName string) ([]Feature, error)
}

// Geoplateforme est l'implémentation HTTP réelle du Fetcher.
type Geoplateforme struct {
	Client  *http.Client // nil = client avec timeout 120 s (couches lourdes)
	BaseURL string       // vide = DefaultBaseURL
}

// pageSize borne chaque GetFeature : les couches les plus volumineuses (APB,
// ~1100 entités aux géométries détaillées) passent en trois pages plutôt
// qu'une réponse monstre.
const pageSize = 500

func (g *Geoplateforme) FetchLayer(ctx context.Context, typeName string) ([]Feature, error) {
	base := g.BaseURL
	if base == "" {
		base = DefaultBaseURL
	}
	client := g.Client
	if client == nil {
		client = &http.Client{Timeout: 120 * time.Second}
	}

	var features []Feature
	for start := 0; ; start += pageSize {
		page, err := g.fetchPage(ctx, client, base, typeName, start)
		if err != nil {
			return nil, err
		}
		features = append(features, page...)
		// Page incomplète = dernière page (convention WFS 2.0).
		if len(page) < pageSize {
			return features, nil
		}
		// Politesse amont entre deux pages, comme les imports existants.
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(200 * time.Millisecond):
		}
	}
}

func (g *Geoplateforme) fetchPage(ctx context.Context, client *http.Client, base, typeName string, start int) ([]Feature, error) {
	q := url.Values{
		"SERVICE":      {"WFS"},
		"VERSION":      {"2.0.0"},
		"REQUEST":      {"GetFeature"},
		"TYPENAMES":    {typeName},
		"OUTPUTFORMAT": {"application/json"},
		"SRSNAME":      {"EPSG:4326"},
		"COUNT":        {fmt.Sprint(pageSize)},
		"STARTINDEX":   {fmt.Sprint(start)},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"?"+q.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "EnPleinAir-api/0.1 (import zones bivouac)")
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("géoplateforme WFS injoignable : %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
		return nil, fmt.Errorf("géoplateforme WFS : statut %d : %s", resp.StatusCode, body)
	}

	// Champs utiles de la FeatureCollection amont ; le reste est ignoré.
	var out struct {
		Features []struct {
			Geometry   json.RawMessage `json:"geometry"`
			Properties struct {
				IDMnhn    string `json:"id_mnhn"`
				NomSite   string `json:"nom_site"`
				URLFiche  string `json:"url_fiche"`
				Operateur string `json:"operateur"`
				Marin     string `json:"marin"` // "T" / "F"
				Zone      string `json:"zone"`  // parcs nationaux uniquement
			} `json:"properties"`
		} `json:"features"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, fmt.Errorf("géoplateforme WFS : réponse illisible : %w", err)
	}

	features := make([]Feature, 0, len(out.Features))
	for _, f := range out.Features {
		// Géométrie absente ou identifiant vide : entité inexploitable.
		if len(f.Geometry) == 0 || string(f.Geometry) == "null" || f.Properties.IDMnhn == "" {
			continue
		}
		features = append(features, Feature{
			IDMnhn:    f.Properties.IDMnhn,
			NomSite:   f.Properties.NomSite,
			URLFiche:  f.Properties.URLFiche,
			Operateur: f.Properties.Operateur,
			ZonePN:    f.Properties.Zone,
			Marin:     f.Properties.Marin == "T",
			Geometry:  f.Geometry,
		})
	}
	return features, nil
}
