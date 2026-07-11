// Package seed contient la logique pure d'enrichissement des sentiers :
// assemblage des tronçons OSM, dénivelé filtré, durée et cotation.
// C'est l'embryon du pipeline OSM du jalon 2.
package seed

import "math"

type Point struct {
	Lat float64
	Lng float64
}

const earthRadiusM = 6_371_008.8

func HaversineM(a, b Point) float64 {
	const deg = math.Pi / 180
	dLat := (b.Lat - a.Lat) * deg
	dLng := (b.Lng - a.Lng) * deg
	sinLat := math.Sin(dLat / 2)
	sinLng := math.Sin(dLng / 2)
	h := sinLat*sinLat + math.Cos(a.Lat*deg)*math.Cos(b.Lat*deg)*sinLng*sinLng
	return 2 * earthRadiusM * math.Asin(math.Min(1, math.Sqrt(h)))
}

// StitchWays fusionne des tronçons (ways OSM) non ordonnés, éventuellement
// inversés, en une polyligne continue. Retourne ok=false si un tronçon ne se
// raccorde pas (extrémités distantes de plus de ~30 m).
func StitchWays(ways [][]Point) ([]Point, bool) {
	const joinToleranceM = 30

	if len(ways) == 0 {
		return nil, false
	}
	remaining := make([][]Point, 0, len(ways))
	for _, w := range ways {
		if len(w) >= 2 {
			remaining = append(remaining, w)
		}
	}
	if len(remaining) == 0 {
		return nil, false
	}

	line := append([]Point{}, remaining[0]...)
	remaining = remaining[1:]

	for len(remaining) > 0 {
		attached := false
		for i, w := range remaining {
			switch {
			case HaversineM(line[len(line)-1], w[0]) < joinToleranceM:
				line = append(line, w[1:]...)
			case HaversineM(line[len(line)-1], w[len(w)-1]) < joinToleranceM:
				line = append(line, reversed(w)[1:]...)
			case HaversineM(line[0], w[len(w)-1]) < joinToleranceM:
				line = append(w[:len(w)-1], line...)
			case HaversineM(line[0], w[0]) < joinToleranceM:
				line = append(reversed(w)[:len(w)-1], line...)
			default:
				continue
			}
			remaining = append(remaining[:i], remaining[i+1:]...)
			attached = true
			break
		}
		if !attached {
			return nil, false
		}
	}
	return line, true
}

func reversed(pts []Point) []Point {
	out := make([]Point, len(pts))
	for i, p := range pts {
		out[len(pts)-1-i] = p
	}
	return out
}

// AscentDescent cumule le dénivelé positif et négatif en filtrant le bruit
// altimétrique : une variation n'est comptée que lorsqu'elle dépasse le seuil
// d'hystérésis depuis le dernier extrême retenu (sans lissage, le bruit GPS/MNT
// gonfle le D+ de 20 à 40 %).
func AscentDescent(elevations []float64, hysteresisM float64) (ascent, descent float64) {
	if len(elevations) == 0 {
		return 0, 0
	}
	ref := elevations[0]
	for _, e := range elevations[1:] {
		delta := e - ref
		if delta > hysteresisM {
			ascent += delta
			ref = e
		} else if delta < -hysteresisM {
			descent += -delta
			ref = e
		}
	}
	return ascent, descent
}

// DurationDIN33466 estime la durée de marche en minutes (norme DIN 33466 /
// méthode des clubs alpins) : 4 km/h à plat, 300 m/h en montée, 500 m/h en
// descente ; temps total = max(horizontal, vertical) + min(...)/2.
func DurationDIN33466(lengthM, ascentM, descentM float64) int {
	horizontal := lengthM / 4000  // heures
	vertical := ascentM/300 + descentM/500
	total := math.Max(horizontal, vertical) + math.Min(horizontal, vertical)/2
	return int(math.Round(total * 60))
}

// EffortLevel calcule la cotation Effort (1-5, inspirée FFRandonnée) à partir
// des kilomètres-effort : distance + 1 km par 100 m de D+.
func EffortLevel(lengthM, ascentM float64) int {
	kmEffort := lengthM/1000 + ascentM/100
	switch {
	case kmEffort < 8:
		return 1
	case kmEffort < 15:
		return 2
	case kmEffort < 25:
		return 3
	case kmEffort < 40:
		return 4
	default:
		return 5
	}
}
