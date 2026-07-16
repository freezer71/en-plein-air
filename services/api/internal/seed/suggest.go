package seed

import (
	"math"
	"sort"
)

// BivouacSpot est un emplacement de bivouac suggéré le long d'un tracé.
type BivouacSpot struct {
	Point      Point
	AlongM     float64
	ElevationM float64
	SlopePct   float64
	// Distance au cours d'eau le plus proche ; -1 quand les cours d'eau
	// n'ont pas pu être chargés (critère eau alors ignoré).
	WaterDistM float64
	Score      float64 // 0..1
}

// Critères de standardisation d'un emplacement de bivouac.
const (
	suggestWindowM     = 75  // demi-fenêtre pour la pente locale
	suggestMaxSlopePct = 8   // au-delà : trop pentu pour une tente
	suggestMinWaterM   = 60  // trop proche de l'eau : zone humide, crues, faune
	suggestGoodWaterM  = 400 // en deçà : eau facilement accessible (bonus)
	suggestFarWaterM   = 2000
	suggestMaxSpots    = 5
	suggestSpacingM    = 500
)

// SuggestBivouacSpots propose des emplacements de bivouac « standardisés »
// le long d'un tracé échantillonné : terrain localement plat, ni trop proche
// ni trop loin d'un cours d'eau. points/dists/elevations sont parallèles.
// waterways est optionnel (nil : critère eau ignoré, WaterDistM = -1).
func SuggestBivouacSpots(points []Point, dists, elevations []float64, waterways [][]Point) []BivouacSpot {
	n := len(points)
	if n == 0 || len(dists) != n || len(elevations) != n {
		return nil
	}

	candidates := []BivouacSpot{}
	for i := range points {
		slope := localSlopePct(dists, elevations, i)
		if slope >= suggestMaxSlopePct {
			continue
		}
		waterDist := -1.0
		if waterways != nil {
			waterDist = distToWaterwaysM(points[i], waterways)
			if math.IsInf(waterDist, 1) {
				// Aucun cours d'eau exploitable dans la zone : critère eau
				// ignoré (sentinelle -1) plutôt qu'une distance +Inf qui
				// donnerait un int poubelle à l'insertion.
				waterDist = -1
			} else if waterDist < suggestMinWaterM {
				continue
			}
		}
		candidates = append(candidates, BivouacSpot{
			Point:      points[i],
			AlongM:     dists[i],
			ElevationM: elevations[i],
			SlopePct:   slope,
			WaterDistM: waterDist,
			Score:      spotScore(slope, waterDist),
		})
	}

	// Meilleurs d'abord, puis sélection gloutonne espacée d'au moins 500 m.
	sort.Slice(candidates, func(a, b int) bool {
		return candidates[a].Score > candidates[b].Score
	})
	selected := []BivouacSpot{}
	for _, c := range candidates {
		if len(selected) >= suggestMaxSpots {
			break
		}
		tooClose := false
		for _, s := range selected {
			if math.Abs(c.AlongM-s.AlongM) < suggestSpacingM {
				tooClose = true
				break
			}
		}
		if !tooClose {
			selected = append(selected, c)
		}
	}
	sort.Slice(selected, func(a, b int) bool {
		return selected[a].AlongM < selected[b].AlongM
	})
	return selected
}

// localSlopePct estime la pente locale (%) : amplitude d'altitude dans une
// fenêtre de ±suggestWindowM autour de l'échantillon, rapportée à sa longueur.
func localSlopePct(dists, elevations []float64, i int) float64 {
	lo, hi := i, i
	for lo > 0 && dists[i]-dists[lo-1] <= suggestWindowM {
		lo--
	}
	for hi < len(dists)-1 && dists[hi+1]-dists[i] <= suggestWindowM {
		hi++
	}
	// Échantillonnage plus lâche que la fenêtre : regarder au moins les
	// voisins immédiats, sinon la pente serait aveugle.
	if lo == i && i > 0 {
		lo = i - 1
	}
	if hi == i && i < len(dists)-1 {
		hi = i + 1
	}
	if hi == lo {
		return 0
	}
	span := dists[hi] - dists[lo]
	if span <= 0 {
		// Points GPX dupliqués (même distance cumulée) : éviter le 0/0 = NaN
		// qui échapperait au filtre de pente et produirait un Score NaN.
		return 0
	}
	minE, maxE := elevations[lo], elevations[lo]
	for j := lo + 1; j <= hi; j++ {
		minE = math.Min(minE, elevations[j])
		maxE = math.Max(maxE, elevations[j])
	}
	return (maxE - minE) / span * 100
}

// spotScore combine planéité (70 %) et accès à l'eau (30 %).
func spotScore(slopePct, waterDistM float64) float64 {
	slopeScore := 1 - slopePct/suggestMaxSlopePct
	waterScore := 0.7 // neutre quand les cours d'eau sont inconnus
	if waterDistM >= 0 {
		switch {
		case waterDistM <= suggestGoodWaterM:
			waterScore = 1
		case waterDistM >= suggestFarWaterM:
			waterScore = 0.4
		default:
			waterScore = 1 - 0.6*(waterDistM-suggestGoodWaterM)/(suggestFarWaterM-suggestGoodWaterM)
		}
	}
	return 0.7*slopeScore + 0.3*waterScore
}

// distToWaterwaysM retourne la distance minimale (m) d'un point aux
// polylignes de cours d'eau, en projection locale équirectangulaire.
func distToWaterwaysM(p Point, waterways [][]Point) float64 {
	const deg = math.Pi / 180
	cosLat := math.Cos(p.Lat * deg)
	toXY := func(q Point) (float64, float64) {
		return (q.Lng - p.Lng) * deg * earthRadiusM * cosLat,
			(q.Lat - p.Lat) * deg * earthRadiusM
	}
	best := math.Inf(1)
	for _, line := range waterways {
		for i := 1; i < len(line); i++ {
			ax, ay := toXY(line[i-1])
			bx, by := toXY(line[i])
			best = math.Min(best, distPointSegment(0, 0, ax, ay, bx, by))
		}
		if len(line) == 1 {
			x, y := toXY(line[0])
			best = math.Min(best, math.Hypot(x, y))
		}
	}
	return best
}

func distPointSegment(px, py, ax, ay, bx, by float64) float64 {
	dx, dy := bx-ax, by-ay
	lenSq := dx*dx + dy*dy
	if lenSq == 0 {
		return math.Hypot(px-ax, py-ay)
	}
	t := math.Max(0, math.Min(1, ((px-ax)*dx+(py-ay)*dy)/lenSq))
	return math.Hypot(px-(ax+t*dx), py-(ay+t*dy))
}
