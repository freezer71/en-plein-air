package seed

// ElevationAt interpole linéairement l'altitude à la distance d dans un
// profil [distance cumulée, altitude], borné aux extrémités.
func ElevationAt(profile [][2]float64, d float64) float64 {
	if len(profile) == 0 {
		return 0
	}
	if d <= profile[0][0] {
		return profile[0][1]
	}
	last := profile[len(profile)-1]
	if d >= last[0] {
		return last[1]
	}
	for i := 1; i < len(profile); i++ {
		if d <= profile[i][0] {
			a, b := profile[i-1], profile[i]
			if b[0] == a[0] {
				return b[1]
			}
			t := (d - a[0]) / (b[0] - a[0])
			return a[1] + t*(b[1]-a[1])
		}
	}
	return last[1]
}

// Resample échantillonne une polyligne tous les stepM mètres (en conservant
// le dernier point) ; retourne les points et leur distance cumulée.
func Resample(line []Point, stepM float64) ([]Point, []float64) {
	if len(line) == 0 {
		return nil, nil
	}
	points := []Point{line[0]}
	dists := []float64{0}
	acc := 0.0
	sinceLast := 0.0
	for i := 1; i < len(line); i++ {
		d := HaversineM(line[i-1], line[i])
		acc += d
		sinceLast += d
		if sinceLast >= stepM || i == len(line)-1 {
			points = append(points, line[i])
			dists = append(dists, acc)
			sinceLast = 0
		}
	}
	return points, dists
}
