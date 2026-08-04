package trails

import (
	"context"
	"testing"

	"enpleinair/api/internal/seed"
)

type fakePoiFetcher struct {
	items []RawPoi
}

func (f *fakePoiFetcher) Pois(_ context.Context, _, _, _, _ float64) ([]RawPoi, error) {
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
	fetcher := &fakePoiFetcher{items: []RawPoi{
		// Fontaine à ~30 m au nord du 3e point (~0.0003° lat) : gardée.
		{Kind: "water", Nature: "fountain", Lat: 45.9203, Lng: 6.874, Name: "Fontaine du village"},
		// Source à ~2 km au nord : écartée (au-delà de 200 m).
		{Kind: "water", Nature: "spring", Lat: 45.94, Lng: 6.874},
		// Aire de bivouac à ~50 m du 8e point : gardée.
		{Kind: "camp", Lat: 45.9204, Lng: 6.884, Name: "Aire du lac"},
	}}

	pois, err := ComputeTrailPois(context.Background(), fetcher, points, dists)
	if err != nil {
		t.Fatalf("erreur inattendue : %v", err)
	}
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
	if pois[0].Nature == nil || *pois[0].Nature != "fountain" {
		t.Fatalf("la nature de la fontaine doit être propagée : %+v", pois[0])
	}
	if pois[0].Name == nil || *pois[0].Name != "Fontaine du village" {
		t.Fatalf("nom perdu : %+v", pois[0])
	}
	if pois[1].Nature != nil {
		t.Fatalf("l'aire de bivouac ne doit pas avoir de nature : %+v", pois[1])
	}
}

// failingPoiFetcher simule le WFS Géoplateforme injoignable (timeout).
type failingPoiFetcher struct{}

func (failingPoiFetcher) Pois(context.Context, float64, float64, float64, float64) ([]RawPoi, error) {
	return nil, context.DeadlineExceeded
}

func TestComputeTrailPoisBestEffort(t *testing.T) {
	points, dists := testLine()
	pois, err := ComputeTrailPois(context.Background(), nil, points, dists)
	if pois != nil || err != nil {
		t.Fatalf("sans fetcher : attendu (nil, nil), obtenu (%+v, %v)", pois, err)
	}
	// Fetch en échec : pas de POI, mais l'erreur remonte (pour le log appelant).
	pois, err = ComputeTrailPois(context.Background(), failingPoiFetcher{}, points, dists)
	if pois != nil || err == nil {
		t.Fatalf("fetch en échec : attendu (nil, err), obtenu (%+v, %v)", pois, err)
	}
}
