// Commande de seed : importe quelques sentiers réels d'OpenStreetMap
// (Overpass, autour de Chamonix) enrichis d'altimétrie (Open-Meteo), pour
// disposer d'un catalogue pilote avant le vrai pipeline France (jalon 2).
//
//	DATABASE_URL=postgres://... go run ./cmd/seed
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/seed"
)

const (
	// Vallée de Chamonix — zone pilote du jalon 1.
	bbox         = "45.85,6.75,46.00,7.00"
	maxTrails    = 8
	minLengthM   = 3_000
	maxLengthM   = 30_000
	sampleStepM  = 100
	hysteresisM  = 10
	profileSize  = 100
	overpassURL  = "https://overpass-api.de/api/interpreter"
	elevationURL = "https://api.open-meteo.com/v1/elevation"
)

type overpassResponse struct {
	Elements []struct {
		ID      int64             `json:"id"`
		Tags    map[string]string `json:"tags"`
		Members []struct {
			Type     string `json:"type"`
			Role     string `json:"role"`
			Geometry []struct {
				Lat float64 `json:"lat"`
				Lon float64 `json:"lon"`
			} `json:"geometry"`
		} `json:"members"`
	} `json:"elements"`
}

func main() {
	ctx := context.Background()
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL est requise")
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("connexion : %v", err)
	}
	defer pool.Close()

	relations, err := fetchOverpass(ctx)
	if err != nil {
		log.Fatalf("overpass : %v", err)
	}
	log.Printf("%d relations candidates", len(relations.Elements))

	inserted := 0
	for _, rel := range relations.Elements {
		if inserted >= maxTrails {
			break
		}
		name := rel.Tags["name"]
		if name == "" {
			continue
		}

		var ways [][]seed.Point
		for _, m := range rel.Members {
			if m.Type != "way" || len(m.Geometry) < 2 {
				continue
			}
			if m.Role != "" && m.Role != "main" && m.Role != "forward" && m.Role != "backward" {
				continue
			}
			w := make([]seed.Point, len(m.Geometry))
			for i, g := range m.Geometry {
				w[i] = seed.Point{Lat: g.Lat, Lng: g.Lon}
			}
			ways = append(ways, w)
		}

		line, ok := seed.StitchWays(ways)
		if !ok {
			log.Printf("  ignoré (tronçons discontinus) : %s", name)
			continue
		}
		length := lineLength(line)
		if length < minLengthM || length > maxLengthM {
			log.Printf("  ignoré (%.1f km hors bornes) : %s", length/1000, name)
			continue
		}

		samples, sampleDists := resample(line, sampleStepM)
		elevations, err := fetchElevations(ctx, samples)
		if err != nil {
			log.Printf("  altitude indisponible pour %s : %v", name, err)
			continue
		}
		ascent, descent := seed.AscentDescent(elevations, hysteresisM)
		duration := seed.DurationDIN33466(length, ascent, descent)
		effort := seed.EffortLevel(length, ascent)
		profile := buildProfile(sampleDists, elevations, profileSize)

		if err := upsertTrail(ctx, pool, rel.ID, name, rel.Tags["ref"], line, length, ascent, descent, duration, effort, profile); err != nil {
			log.Fatalf("insertion de %s : %v", name, err)
		}
		log.Printf("  ✓ %s — %.1f km, +%.0f m, -%.0f m, %d min, effort %d",
			name, length/1000, ascent, descent, duration, effort)
		inserted++
	}
	log.Printf("%d sentiers importés", inserted)
}

func fetchOverpass(ctx context.Context) (*overpassResponse, error) {
	query := fmt.Sprintf(`[out:json][timeout:60];relation["route"="hiking"]["name"](%s);out body geom;`, bbox)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, overpassURL,
		strings.NewReader(url.Values{"data": {query}}.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	// L'étiquette Overpass exige un User-Agent identifiable.
	req.Header.Set("User-Agent", "EnPleinAir-seed/0.1 (dev; jalon 1)")
	resp, err := (&http.Client{Timeout: 90 * time.Second}).Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, fmt.Errorf("statut %d : %s", resp.StatusCode, body)
	}
	var out overpassResponse
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	return &out, nil
}

// resample échantillonne la ligne tous les stepM mètres ; retourne les points
// et leur distance cumulée.
func resample(line []seed.Point, stepM float64) ([]seed.Point, []float64) {
	points := []seed.Point{line[0]}
	dists := []float64{0}
	acc := 0.0
	sinceLast := 0.0
	for i := 1; i < len(line); i++ {
		d := seed.HaversineM(line[i-1], line[i])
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

func fetchElevations(ctx context.Context, points []seed.Point) ([]float64, error) {
	out := make([]float64, 0, len(points))
	for start := 0; start < len(points); start += 100 {
		end := min(start+100, len(points))
		lats := make([]string, 0, end-start)
		lngs := make([]string, 0, end-start)
		for _, p := range points[start:end] {
			lats = append(lats, fmt.Sprintf("%.6f", p.Lat))
			lngs = append(lngs, fmt.Sprintf("%.6f", p.Lng))
		}
		u := fmt.Sprintf("%s?latitude=%s&longitude=%s",
			elevationURL, strings.Join(lats, ","), strings.Join(lngs, ","))
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
		if err != nil {
			return nil, err
		}
		resp, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
		if err != nil {
			return nil, err
		}
		var body struct {
			Elevation []float64 `json:"elevation"`
		}
		err = json.NewDecoder(resp.Body).Decode(&body)
		resp.Body.Close()
		if err != nil {
			return nil, err
		}
		if len(body.Elevation) != end-start {
			return nil, fmt.Errorf("réponse elevation incomplète (%d/%d)", len(body.Elevation), end-start)
		}
		out = append(out, body.Elevation...)
		time.Sleep(200 * time.Millisecond) // politesse envers l'API gratuite
	}
	return out, nil
}

func buildProfile(dists, elevations []float64, size int) [][2]float64 {
	n := len(dists)
	if n == 0 {
		return nil
	}
	step := max(1, n/size)
	profile := make([][2]float64, 0, size+1)
	for i := 0; i < n; i += step {
		profile = append(profile, [2]float64{dists[i], elevations[i]})
	}
	if (n-1)%step != 0 {
		profile = append(profile, [2]float64{dists[n-1], elevations[n-1]})
	}
	return profile
}

func lineLength(line []seed.Point) float64 {
	total := 0.0
	for i := 1; i < len(line); i++ {
		total += seed.HaversineM(line[i-1], line[i])
	}
	return total
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(name string, id int64) string {
	s := strings.ToLower(name)
	replacer := strings.NewReplacer(
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"à", "a", "â", "a", "ô", "o", "î", "i", "ï", "i",
		"û", "u", "ù", "u", "ü", "u", "ç", "c", "'", "-",
	)
	s = replacer.Replace(s)
	s = strings.Trim(slugRe.ReplaceAllString(s, "-"), "-")
	return fmt.Sprintf("%s-%d", s, id)
}

func upsertTrail(ctx context.Context, pool *pgxpool.Pool, osmID int64, name, ref string,
	line []seed.Point, lengthM, ascent, descent float64, durationMin, effort int,
	profile [][2]float64) error {

	var wkt strings.Builder
	wkt.WriteString("MULTILINESTRING((")
	for i, p := range line {
		if i > 0 {
			wkt.WriteString(",")
		}
		fmt.Fprintf(&wkt, "%.6f %.6f", p.Lng, p.Lat)
	}
	wkt.WriteString("))")

	profileJSON, err := json.Marshal(profile)
	if err != nil {
		return err
	}

	_, err = pool.Exec(ctx, `
		INSERT INTO trails (osm_relation_id, slug, name, ref, geom, geom_simplified,
			length_m, ascent_m, descent_m, duration_est_min, effort_level, elevation_profile)
		VALUES ($1, $2, $3, NULLIF($4, ''),
			ST_GeomFromText($5, 4326),
			ST_SimplifyPreserveTopology(ST_GeomFromText($5, 4326), 0.00005),
			$6, $7, $8, $9, $10, $11)
		ON CONFLICT (osm_relation_id) DO UPDATE SET
			name = EXCLUDED.name, ref = EXCLUDED.ref,
			geom = EXCLUDED.geom, geom_simplified = EXCLUDED.geom_simplified,
			length_m = EXCLUDED.length_m, ascent_m = EXCLUDED.ascent_m,
			descent_m = EXCLUDED.descent_m, duration_est_min = EXCLUDED.duration_est_min,
			effort_level = EXCLUDED.effort_level, elevation_profile = EXCLUDED.elevation_profile,
			imported_at = now()`,
		osmID, slugify(name, osmID), name, ref, wkt.String(),
		int(lengthM), int(ascent), int(descent), durationMin, effort, profileJSON)
	return err
}
