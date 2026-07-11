package trails

import (
	"context"
	"testing"

	"enpleinair/api/internal/seed"
)

type fakePoiFetcher struct {
	items []OsmPoi
}

func (f *fakePoiFetcher) Pois(_ context.Context, _, _, _, _ float64) ([]OsmPoi, error) {
	return f.items, nil
}

// Tracé de test : ligne droite ouest→est d'environ 1,5 km à Chamonix,
// échantillonnée tous les ~150 m.
func testLine() ([]seed.Point, []float64) {
	points := make([]seed.Point, 0, 11)
	dists := make([]float64, 0, 11)
	for i := 0; i <= 10; i++ {
		p := seed.Point{Lat: 45.92, Lng: 6.87 + float64(i)*0.002}
		points = append(points, p)
		if i == 0 {
			dists = append(dists, 0)
		} else {
			dists = append(dists, dists[i-1]+seed.HaversineM(points[i-1], p))
		}
	}
	return points, dists
}

func TestComputeTrailPoisFiltersByDistanceAndComputesAlong(t *testing.T) {
	points, dists := testLine()
	fetcher := &fakePoiFetcher{items: []OsmPoi{
		// Fontaine à ~30 m au nord du 3e point (~0.0003° lat) : gardée.
		{Kind: "water", Potable: boolPtr(true), Lat: 45.9203, Lng: 6.874, Name: "Fontaine du village"},
		// Source à ~2 km au nord : écartée (au-delà de 200 m).
		{Kind: "water", Lat: 45.94, Lng: 6.874},
		// Aire de bivouac à ~50 m du 8e point : gardée.
		{Kind: "camp", Lat: 45.9204, Lng: 6.884, Name: "Aire du lac"},
	}}

	pois := ComputeTrailPois(context.Background(), fetcher, points, dists)
	if len(pois) != 2 {
		t.Fatalf("pois = %d, attendu 2 (filtre 200 m) : %+v", len(pois), pois)
	}
	// Triés le long du tracé : la fontaine (point 2) avant l'aire (point 7).
	if pois[0].Kind != "water" || pois[1].Kind != "camp" {
		t.Fatalf("ordre inattendu : %+v", pois)
	}
	if pois[0].AlongM <= 0 || pois[0].AlongM >= pois[1].AlongM {
		t.Fatalf("alongM incohérents : %d puis %d", pois[0].AlongM, pois[1].AlongM)
	}
	if pois[0].Potable == nil || !*pois[0].Potable {
		t.Fatalf("la fontaine doit être potable : %+v", pois[0])
	}
	if pois[0].Name == nil || *pois[0].Name != "Fontaine du village" {
		t.Fatalf("nom perdu : %+v", pois[0])
	}
}

func TestComputeTrailPoisBestEffort(t *testing.T) {
	points, dists := testLine()
	if pois := ComputeTrailPois(context.Background(), nil, points, dists); pois != nil {
		t.Fatalf("sans fetcher : attendu nil, obtenu %+v", pois)
	}
}

func boolPtr(v bool) *bool { return &v }
