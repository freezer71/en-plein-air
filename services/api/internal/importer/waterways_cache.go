package importer

import (
	"context"
	"fmt"
	"time"

	"enpleinair/api/internal/seed"
	"enpleinair/api/internal/trails"
)

// defaultWaterwaysTileDeg : maillage utilisé quand TileDeg n'est pas
// renseigné (zéro) — même valeur que cmd/import-trails en prod. Sans
// défaut, un TileDeg à zéro fait boucler AlignedTiles en pas nul/NaN et
// renvoie silencieusement zéro tuile (donc zéro cours d'eau).
const defaultWaterwaysTileDeg = 0.25

// CachedWaterways décore un trails.WaterwayFetcher d'un cache disque par
// tuile alignée : les sentiers d'une même vallée partagent leurs cours
// d'eau au lieu de déclencher chacun une requête Overpass (c'était le
// coût dominant du seed pilote).
type CachedWaterways struct {
	Upstream trails.WaterwayFetcher
	Cache    *Cache
	TileDeg  float64       // 0.25 en prod
	Sleep    time.Duration // pause après chaque requête amont réelle
}

// Vérification statique : CachedWaterways reste substituable à l'amont.
var _ trails.WaterwayFetcher = (*CachedWaterways)(nil)

func (c *CachedWaterways) Waterways(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error) {
	tileDeg := c.TileDeg
	if tileDeg <= 0 {
		tileDeg = defaultWaterwaysTileDeg
	}
	var out [][]seed.Point
	for _, tile := range AlignedTiles(BBox{minLat, minLng, maxLat, maxLng}, tileDeg) {
		key := fmt.Sprintf("eau/%.2f_%.2f.json", tile.MinLat, tile.MinLng)
		var lines [][]seed.Point
		hit, err := c.Cache.Get(key, &lines)
		if err != nil {
			return nil, err
		}
		if !hit {
			lines, err = c.Upstream.Waterways(ctx, tile.MinLat, tile.MinLng, tile.MaxLat, tile.MaxLng)
			if err != nil {
				return nil, err
			}
			if err := c.Cache.Put(key, lines); err != nil {
				return nil, err
			}
			sleepCtx(ctx, c.Sleep)
		}
		out = append(out, lines...)
	}
	return out, nil
}
