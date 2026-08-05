package importer

import (
	"context"
	"testing"

	"enpleinair/api/internal/seed"
)

type fakeWaterways struct{ calls int }

func (f *fakeWaterways) Waterways(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error) {
	f.calls++
	return [][]seed.Point{{{Lat: minLat, Lng: minLng}, {Lat: maxLat, Lng: maxLng}}}, nil
}

func TestCachedWaterwaysTileDegZeroUtiliseLeDefaut(t *testing.T) {
	// TileDeg non renseigné (zéro) : sans défaut, AlignedTiles boucle en pas
	// nul/NaN et ne renvoie silencieusement aucune tuile.
	up := &fakeWaterways{}
	c := &CachedWaterways{Upstream: up, Cache: &Cache{Dir: t.TempDir()}}

	lines, err := c.Waterways(context.Background(), 45.51, 6.51, 45.60, 6.60)
	if err != nil {
		t.Fatalf("Waterways : %v", err)
	}
	if up.calls != 1 || len(lines) != 1 {
		t.Fatalf("appels amont = %d, lignes = %d : attendu 1/1 (comportement TileDeg=0,25 par défaut)", up.calls, len(lines))
	}
}

func TestCachedWaterwaysPartageLesTuiles(t *testing.T) {
	up := &fakeWaterways{}
	c := &CachedWaterways{Upstream: up, Cache: &Cache{Dir: t.TempDir()}, TileDeg: 0.25}

	// Deux sentiers voisins dans la même tuile 0,25° : un seul appel amont.
	if _, err := c.Waterways(context.Background(), 45.51, 6.51, 45.60, 6.60); err != nil {
		t.Fatalf("1er appel : %v", err)
	}
	if _, err := c.Waterways(context.Background(), 45.55, 6.55, 45.70, 6.70); err != nil {
		t.Fatalf("2e appel : %v", err)
	}
	// 1er appel : tuile 45.50/6.50. 2e : 45.50/6.50 (cache) + 45.50/6.75 ?
	// Non — 45.70/6.70 reste dans 45.50..45.75/6.50..6.75 : toujours 1 tuile.
	if up.calls != 1 {
		t.Fatalf("appels amont = %d, attendu 1", up.calls)
	}

	// Une emprise à cheval sur deux tuiles en longitude : 1 appel de plus.
	lines, err := c.Waterways(context.Background(), 45.51, 6.70, 45.60, 6.80)
	if err != nil {
		t.Fatalf("3e appel : %v", err)
	}
	if up.calls != 2 {
		t.Fatalf("appels amont = %d, attendu 2", up.calls)
	}
	if len(lines) != 2 { // les lignes des deux tuiles sont concaténées
		t.Fatalf("lignes = %d, attendu 2", len(lines))
	}
}
