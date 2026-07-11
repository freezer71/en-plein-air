package seed

import (
	"math"
	"testing"
)

func TestStitchWaysMergesUnorderedAndReversedSegments(t *testing.T) {
	a := Point{Lat: 45.90, Lng: 6.80}
	b := Point{Lat: 45.91, Lng: 6.81}
	c := Point{Lat: 45.92, Lng: 6.82}
	d := Point{Lat: 45.93, Lng: 6.83}

	// Trois tronçons en désordre, dont un inversé : B→A, C→D, B→C.
	ways := [][]Point{
		{b, a},
		{c, d},
		{b, c},
	}
	line, ok := StitchWays(ways)
	if !ok {
		t.Fatal("les tronçons contigus doivent se fondre en une seule ligne")
	}
	if len(line) != 4 {
		t.Fatalf("longueur = %d, attendu 4 points", len(line))
	}
	// La ligne doit être A..D ou D..A.
	first, last := line[0], line[len(line)-1]
	if !(first == a && last == d) && !(first == d && last == a) {
		t.Fatalf("extrémités inattendues : %+v .. %+v", first, last)
	}
}

func TestStitchWaysReportsDisconnectedSegments(t *testing.T) {
	ways := [][]Point{
		{{Lat: 45.90, Lng: 6.80}, {Lat: 45.91, Lng: 6.81}},
		{{Lat: 45.99, Lng: 6.99}, {Lat: 46.00, Lng: 7.00}}, // disjoint
	}
	if _, ok := StitchWays(ways); ok {
		t.Fatal("des tronçons disjoints ne doivent pas produire une ligne continue")
	}
}

func TestAscentDescentWithHysteresis(t *testing.T) {
	elevations := []float64{1000, 1004, 1000, 1012, 1050, 1045, 1040, 1029}
	up, down := AscentDescent(elevations, 10)
	if up != 50 {
		t.Fatalf("D+ = %v, attendu 50 (le bruit ±4 m doit être ignoré)", up)
	}
	if down != 21 {
		t.Fatalf("D- = %v, attendu 21", down)
	}
}

func TestAscentDescentIgnoresPureNoise(t *testing.T) {
	elevations := []float64{1000, 1003, 998, 1002, 999, 1001}
	up, down := AscentDescent(elevations, 10)
	if up != 0 || down != 0 {
		t.Fatalf("bruit pur : D+/D- = %v/%v, attendu 0/0", up, down)
	}
}

func TestDIN33466Duration(t *testing.T) {
	// 12 km, +800 m, -400 m : 3 h horizontal ; 2,67+0,8 = 3,47 h vertical ;
	// total = max + min/2 = 3,47 + 1,5 ≈ 4,97 h ≈ 298 min.
	minutes := DurationDIN33466(12_000, 800, 400)
	if math.Abs(float64(minutes)-298) > 2 {
		t.Fatalf("durée = %d min, attendu ≈298", minutes)
	}
}

func TestEffortLevel(t *testing.T) {
	cases := []struct {
		lengthM  float64
		ascentM  float64
		expected int
	}{
		{4_000, 100, 1},   // 4 + 1 = 5 km-effort
		{8_000, 300, 2},   // 8 + 3 = 11
		{12_000, 800, 3},  // 12 + 8 = 20
		{20_000, 1500, 4}, // 20 + 15 = 35
		{30_000, 2500, 5}, // 30 + 25 = 55
	}
	for _, c := range cases {
		if got := EffortLevel(c.lengthM, c.ascentM); got != c.expected {
			t.Fatalf("EffortLevel(%v, %v) = %d, attendu %d", c.lengthM, c.ascentM, got, c.expected)
		}
	}
}
