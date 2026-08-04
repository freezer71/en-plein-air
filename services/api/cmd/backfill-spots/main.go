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
	poiFetcher := &trails.GeoplateformePois{}

	// Catalogue uniquement : les traces des utilisateurs (owner_id non nul) sont
	// enrichies à l'import et via leur bouton « Recalculer » — un backfill sur
	// elles risquerait d'écraser leurs POI si le WFS Géoplateforme est
	// momentanément instable.
	rows, err := pool.Query(ctx,
		`SELECT id, slug, ST_AsGeoJSON(geom), COALESCE(elevation_profile, 'null')
		 FROM trails
		 WHERE owner_id IS NULL AND deleted_at IS NULL
		 ORDER BY slug`)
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

		spots, err := trails.ComputeBivouacSpots(ctx, fetcher, points, dists, elevations)
		if err != nil {
			log.Printf("  %s : cours d'eau indisponibles, bivouacs sans critère eau : %v", t.slug, err)
		}
		if err := store.ReplaceBivouacSpots(ctx, t.id, spots); err != nil {
			// Un échec isolé (DB) ne doit pas interrompre le reste du catalogue.
			log.Printf("  %s : enregistrement bivouacs échoué : %v", t.slug, err)
			continue
		}
		time.Sleep(1 * time.Second) // politesse envers Overpass

		// Ne remplacer les POI que sur succès avéré du fetch : sinon on
		// effacerait les POI déjà stockés à cause d'une indisponibilité
		// passagère (backfill non idempotent).
		pois, err := trails.ComputeTrailPois(ctx, poiFetcher, points, dists)
		if err != nil {
			log.Printf("  %s : POI amont indisponibles, POI existants conservés : %v", t.slug, err)
			time.Sleep(1 * time.Second) // pause avant le sentier suivant
			continue
		}
		if err := store.ReplacePois(ctx, t.id, pois); err != nil {
			log.Printf("  %s : enregistrement POI échoué : %v", t.slug, err)
			continue
		}
		log.Printf("  ✓ %s : %d spots, %d POI", t.slug, len(spots), len(pois))
		time.Sleep(1 * time.Second) // pause avant le sentier suivant
	}
	log.Printf("%d sentiers traités", len(list))
}
