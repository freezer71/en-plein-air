package importer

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

// Miroirs Overpass publics — OSM-FR en tête (hébergé en France, le plus
// réactif sur nos emprises ; même constat que internal/trails/overpass.go).
var tileMirrors = []string{
	"https://overpass.openstreetmap.fr/api/interpreter",
	"https://overpass-api.de/api/interpreter",
	"https://overpass.kumi.systems/api/interpreter",
}

// L'étiquette Overpass exige un User-Agent identifiable.
const tileUserAgent = "EnPleinAir-import/1.0 (catalogue massifs France)"

// Relation est une relation route=hiking prête à assembler : ses membres
// way aux rôles principaux ("", main, forward, backward), dans l'ordre.
type Relation struct {
	ID   int64
	Tags map[string]string
	Ways [][]seed.Point
}

// OverpassTiles télécharge les relations de randonnée d'une tuile, avec
// cache disque de la réponse brute (clé = coordonnées de la tuile) :
// un run interrompu ne réinterroge pas Overpass.
type OverpassTiles struct {
	Client  *http.Client
	BaseURL string        // tests : utilisé seul à la place des miroirs
	Cache   *Cache        // optionnel
	Sleep   time.Duration // pause après chaque requête réelle (0 en test)
}

func (f *OverpassTiles) Relations(ctx context.Context, key string, b BBox) ([]Relation, error) {
	cacheKey := "tuiles/" + key + ".json"
	var raw json.RawMessage
	hit := false
	if f.Cache != nil {
		h, err := f.Cache.Get(cacheKey, &raw)
		if err != nil {
			return nil, err
		}
		hit = h
	}
	if !hit {
		data, err := f.fetch(ctx, b)
		if err != nil {
			return nil, err
		}
		raw = data
		if f.Cache != nil {
			if err := f.Cache.Put(cacheKey, raw); err != nil {
				return nil, err
			}
		}
		sleepCtx(ctx, f.Sleep)
	}
	return parseRelations(raw)
}

func (f *OverpassTiles) fetch(ctx context.Context, b BBox) ([]byte, error) {
	client := f.Client
	if client == nil {
		// Les tuiles denses (Alpes) dépassent la minute de calcul serveur.
		client = &http.Client{Timeout: 5 * time.Minute}
	}
	endpoints := tileMirrors
	if f.BaseURL != "" {
		endpoints = []string{f.BaseURL}
	}
	query := fmt.Sprintf(
		`[out:json][timeout:180];relation["route"="hiking"]["name"](%.4f,%.4f,%.4f,%.4f);out body geom;`,
		b.MinLat, b.MinLng, b.MaxLat, b.MaxLng)
	body := url.Values{"data": {query}}.Encode()

	var lastErr error
	for _, ep := range endpoints {
		for attempt := 0; attempt < 2; attempt++ {
			if attempt > 0 {
				sleepCtx(ctx, f.Sleep*4) // backoff avant la 2e tentative
			}
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			data, err := fetchTileOnce(ctx, client, ep, body)
			if err == nil {
				return data, nil
			}
			lastErr = err
		}
	}
	return nil, fmt.Errorf("overpass injoignable : %w", lastErr)
}

func fetchTileOnce(ctx context.Context, client *http.Client, endpoint, body string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", tileUserAgent)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, fmt.Errorf("%s : statut %d : %s", endpoint, resp.StatusCode, b)
	}
	return io.ReadAll(resp.Body)
}

func parseRelations(raw []byte) ([]Relation, error) {
	var out struct {
		Elements []struct {
			ID      int64             `json:"id"`
			Tags    map[string]string `json:"tags"`
			Members []struct {
				Type     string `json:"type"`
				Role     string `json:"role"`
				Geometry []struct {
					Lat float64 `json:"lat"`
					Lon float64 `json:"lon"`
				} `json:"geometry"`
			} `json:"members"`
		} `json:"elements"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("réponse overpass illisible : %w", err)
	}
	rels := make([]Relation, 0, len(out.Elements))
	for _, el := range out.Elements {
		var ways [][]seed.Point
		for _, m := range el.Members {
			if m.Type != "way" || len(m.Geometry) < 2 {
				continue
			}
			// Rôles secondaires (alternative, excursion, approach…) : hors
			// tracé principal.
			if m.Role != "" && m.Role != "main" && m.Role != "forward" && m.Role != "backward" {
				continue
			}
			w := make([]seed.Point, len(m.Geometry))
			for i, g := range m.Geometry {
				w[i] = seed.Point{Lat: g.Lat, Lng: g.Lon}
			}
			ways = append(ways, w)
		}
		rels = append(rels, Relation{ID: el.ID, Tags: el.Tags, Ways: ways})
	}
	return rels, nil
}
