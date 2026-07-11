// Backfill des spots bivouac suggérés : recalcule les emplacements
// standardisés (pente locale faible, distance à l'eau) de chaque sentier du
// catalogue, à partir du tracé et du profil altimétrique déjà stockés.
//
//	DATABASE_URL=postgres://... go run ./cmd/backfill-spots
package main

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/seed"
	"enpleinair/api/internal/trails"
)

const sampleStepM = 100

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
	store := trails.NewPgStore(pool)
	fetcher := &trails.OverpassWaterways{}
	poiFetcher := &trails.OverpassPois{}

	rows, err := pool.Query(ctx,
		`SELECT id, slug, ST_AsGeoJSON(geom), COALESCE(elevation_profile, 'null') FROM trails ORDER BY slug`)
	if err != nil {
		log.Fatalf("liste des sentiers : %v", err)
	}
	type trail struct {
		id, slug string
		geo      []byte
		profile  [][2]float64
	}
	var list []trail
	for rows.Next() {
		var t trail
		var profileJSON []byte
		if err := rows.Scan(&t.id, &t.slug, &t.geo, &profileJSON); err != nil {
			log.Fatalf("scan : %v", err)
		}
		_ = json.Unmarshal(profileJSON, &t.profile)
		list = append(list, t)
	}
	rows.Close()

	for _, t := range list {
		var geom struct {
			Coordinates [][][2]float64 `json:"coordinates"`
		}
		if err := json.Unmarshal(t.geo, &geom); err != nil {
			log.Printf("  %s : géométrie illisible : %v", t.slug, err)
			continue
		}
		var line []seed.Point
		for _, part := range geom.Coordinates {
			for _, c := range part {
				line = append(line, seed.Point{Lng: c[0], Lat: c[1]})
			}
		}
		if len(line) < 2 || len(t.profile) == 0 {
			log.Printf("  %s : tracé ou profil manquant, ignoré", t.slug)
			continue
		}

		points, dists := seed.Resample(line, sampleStepM)
		elevations := make([]float64, len(points))
		for i, d := range dists {
			elevations[i] = seed.ElevationAt(t.profile, d)
		}

		spots := trails.ComputeBivouacSpots(ctx, fetcher, points, dists, elevations)
		if err := store.ReplaceBivouacSpots(ctx, t.id, spots); err != nil {
			log.Fatalf("  %s : enregistrement : %v", t.slug, err)
		}
		time.Sleep(1 * time.Second) // politesse envers Overpass

		pois := trails.ComputeTrailPois(ctx, poiFetcher, points, dists)
		if err := store.ReplacePois(ctx, t.id, pois); err != nil {
			log.Fatalf("  %s : enregistrement POI : %v", t.slug, err)
		}
		log.Printf("  ✓ %s : %d spots, %d POI", t.slug, len(spots), len(pois))
		time.Sleep(1 * time.Second) // politesse envers Overpass
	}
	log.Printf("%d sentiers traités", len(list))
}
