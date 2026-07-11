package seed

import (
	"math"
	"testing"
)

// makeTrack construit un tracé synthétique plein nord : une suite de segments
// (longueur, pente %) échantillonnés tous les stepM mètres, départ (45, 6) à
// 1000 m d'altitude. Retourne points, distances cumulées et altitudes.
func makeTrack(t *testing.T, stepM float64, segments ...[2]float64) ([]Point, []float64, []float64) {
	t.Helper()
	const mPerDegLat = 111_320.0
	points := []Point{{Lat: 45, Lng: 6}}
	dists := []float64{0}
	elevs := []float64{1000}
	for _, seg := range segments {
		lengthM, slopePct := seg[0], seg[1]
		for done := stepM; done <= lengthM; done += stepM {
			prev := points[len(points)-1]
			points = append(points, Point{Lat: prev.Lat + stepM/mPerDegLat, Lng: prev.Lng})
			dists = append(dists, dists[len(dists)-1]+stepM)
			elevs = append(elevs, elevs[len(elevs)-1]+stepM*slopePct/100)
		}
	}
	return points, dists, elevs
}

// parallelRiver construit un cours d'eau parallèle au tracé, décalé de
// offsetM mètres vers l'est.
func parallelRiver(points []Point, offsetM float64) []Point {
	dLng := offsetM / (111_320.0 * math.Cos(45*math.Pi/180))
	river := make([]Point, len(points))
	for i, p := range points {
		river[i] = Point{Lat: p.Lat, Lng: p.Lng + dLng}
	}
	return river
}

func TestSuggestBivouacSpots_PlateauEntreDeuxRaidillons(t *testing.T) {
	// 1 km à 12 %, 600 m de plateau à 0,5 %, 1 km à -12 %.
	points, dists, elevs := makeTrack(t, 50,
		[2]float64{1000, 12}, [2]float64{600, 0.5}, [2]float64{1000, -12})

	spots := SuggestBivouacSpots(points, dists, elevs, nil)

	if len(spots) == 0 {
		t.Fatal("aucun spot proposé alors qu'un plateau existe")
	}
	for _, s := range spots {
		if s.AlongM < 950 || s.AlongM > 1650 {
			t.Errorf("spot hors du plateau : along=%.0f m", s.AlongM)
		}
		if s.SlopePct >= 8 {
			t.Errorf("pente trop forte retenue : %.1f %%", s.SlopePct)
		}
		if s.WaterDistM != -1 {
			t.Errorf("sans données d'eau, WaterDistM doit être -1, obtenu %.0f", s.WaterDistM)
		}
		if s.Score <= 0 || s.Score > 1 {
			t.Errorf("score hors bornes : %f", s.Score)
		}
	}
}

func TestSuggestBivouacSpots_TropProcheDeLEau(t *testing.T) {
	points, dists, elevs := makeTrack(t, 50, [2]float64{2000, 0.5})
	river := parallelRiver(points, 20) // 20 m : trop proche pour camper

	spots := SuggestBivouacSpots(points, dists, elevs, [][]Point{river})

	if len(spots) != 0 {
		t.Fatalf("%d spots proposés à 20 m d'un cours d'eau", len(spots))
	}
}

func TestSuggestBivouacSpots_EauALaBonneDistance(t *testing.T) {
	points, dists, elevs := makeTrack(t, 50, [2]float64{2000, 0.5})
	river := parallelRiver(points, 150)

	spots := SuggestBivouacSpots(points, dists, elevs, [][]Point{river})

	if len(spots) == 0 {
		t.Fatal("aucun spot alors que l'eau est à 150 m")
	}
	for _, s := range spots {
		if s.WaterDistM < 100 || s.WaterDistM > 200 {
			t.Errorf("distance à l'eau attendue ≈150 m, obtenu %.0f m", s.WaterDistM)
		}
	}
}

func TestSuggestBivouacSpots_EspacementEtPlafond(t *testing.T) {
	// 6 km entièrement plats : beaucoup de candidats.
	points, dists, elevs := makeTrack(t, 50, [2]float64{6000, 0.5})

	spots := SuggestBivouacSpots(points, dists, elevs, nil)

	if len(spots) < 2 {
		t.Fatalf("attendu plusieurs spots sur 6 km plats, obtenu %d", len(spots))
	}
	if len(spots) > 5 {
		t.Fatalf("plafond de 5 spots dépassé : %d", len(spots))
	}
	for i, a := range spots {
		for _, b := range spots[i+1:] {
			if math.Abs(a.AlongM-b.AlongM) < 500 {
				t.Errorf("spots trop rapprochés : %.0f et %.0f m", a.AlongM, b.AlongM)
			}
		}
	}
}

func TestSuggestBivouacSpots_ToutRaide(t *testing.T) {
	points, dists, elevs := makeTrack(t, 50, [2]float64{2000, 15})

	if spots := SuggestBivouacSpots(points, dists, elevs, nil); len(spots) != 0 {
		t.Fatalf("%d spots proposés sur un tracé à 15 %%", len(spots))
	}
}

// Le pas d'échantillonnage du backfill (100 m) est plus grand que la fenêtre
// de pente : la pente doit quand même être vue (voisins immédiats).
func TestSuggestBivouacSpots_ToutRaideEchantillonnageLarge(t *testing.T) {
	points, dists, elevs := makeTrack(t, 100, [2]float64{2000, 15})

	if spots := SuggestBivouacSpots(points, dists, elevs, nil); len(spots) != 0 {
		t.Fatalf("%d spots proposés sur un tracé à 15 %% échantillonné à 100 m", len(spots))
	}
}
