package seed

import (
	"math"
	"testing"
)

func TestElevationAtInterpolatesLinearly(t *testing.T) {
	profile := [][2]float64{{0, 1000}, {1000, 1100}, {2000, 1050}}

	cases := []struct{ d, want float64 }{
		{0, 1000},
		{500, 1050},   // milieu du premier segment
		{1000, 1100},  // nœud exact
		{1500, 1075},  // milieu du second segment
		{-50, 1000},   // clamp avant le départ
		{2500, 1050},  // clamp après l'arrivée
	}
	for _, c := range cases {
		if got := ElevationAt(profile, c.d); math.Abs(got-c.want) > 0.001 {
			t.Errorf("ElevationAt(%v) = %v, attendu %v", c.d, got, c.want)
		}
	}
}

func TestElevationAtEmptyProfile(t *testing.T) {
	if got := ElevationAt(nil, 100); got != 0 {
		t.Fatalf("profil vide : %v, attendu 0", got)
	}
}

func TestResampleEveryStep(t *testing.T) {
	// Ligne droite plein nord de ~1113 m (0.01° de latitude).
	line := []Point{{Lat: 45, Lng: 6}, {Lat: 45.01, Lng: 6}}
	points, dists := Resample(line, 100)

	if len(points) != len(dists) {
		t.Fatalf("points/dists désalignés : %d/%d", len(points), len(dists))
	}
	if dists[0] != 0 {
		t.Fatalf("la première distance doit être 0 : %v", dists[0])
	}
	last := dists[len(dists)-1]
	if last < 1100 || last > 1130 {
		t.Fatalf("longueur totale inattendue : %v", last)
	}
	// Le dernier point du tracé est toujours conservé.
	if points[len(points)-1] != line[1] {
		t.Fatalf("dernier point perdu : %+v", points[len(points)-1])
	}
}
