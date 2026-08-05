// Commande d'import du catalogue France : sentiers réels d'OpenStreetMap
// (Overpass, par tuiles de massif) enrichis d'altimétrie IGN, de
// suggestions de bivouac et de POI eau/camp. Relançable : caches disque
// et marqueurs de reprise dans -cache (défaut .import-cache/).
//
//	DATABASE_URL=postgres://... go run ./cmd/import-trails [-massifs alpes,jura] [-cache .import-cache]
package main

import (
	"context"
	"flag"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/importer"
	"enpleinair/api/internal/seed"
	"enpleinair/api/internal/trails"
)

func main() {
	massifsFlag := flag.String("massifs", "", "massifs à importer, séparés par des virgules (défaut : tous)")
	cacheFlag := flag.String("cache", ".import-cache", "répertoire de cache et de reprise")
	flag.Parse()

	ctx := context.Background()
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL est requise")
	}
	massifs, err := importer.ParseMassifs(*massifsFlag)
	if err != nil {
		log.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("connexion : %v", err)
	}
	defer pool.Close()

	cache := &importer.Cache{Dir: *cacheFlag}
	trailsStore := trails.NewPgStore(pool)
	waterways := &importer.CachedWaterways{
		Upstream: &trails.OverpassWaterways{},
		Cache:    cache,
		TileDeg:  0.25,
		Sleep:    time.Second, // politesse envers Overpass
	}
	poiFetcher := &trails.GeoplateformePois{}

	// Enrichissement best-effort, mêmes règles que l'ancien seed : un
	// échec amont ne doit ni interrompre l'import ni effacer les POI
	// déjà stockés.
	enrich := func(ctx context.Context, trailID string, samples []seed.Point, dists, elevations []float64) {
		spots, err := trails.ComputeBivouacSpots(ctx, waterways, samples, dists, elevations)
		if err != nil {
			log.Printf("  cours d'eau indisponibles, bivouacs sans critère eau : %v", err)
		}
		if err := trailsStore.ReplaceBivouacSpots(ctx, trailID, spots); err != nil {
			log.Printf("  enregistrement bivouacs échoué : %v", err)
		}
		pois, err := trails.ComputeTrailPois(ctx, poiFetcher, samples, dists)
		if err != nil {
			log.Printf("  POI amont indisponibles, POI existants conservés : %v", err)
			return
		}
		if err := trailsStore.ReplacePois(ctx, trailID, pois); err != nil {
			log.Printf("  enregistrement POI échoué : %v", err)
		}
	}

	stats, err := importer.Run(ctx, importer.Config{
		Massifs:   massifs,
		Relations: &importer.OverpassTiles{Cache: cache, Sleep: time.Second},
		Elevation: &importer.IGNElevation{Sleep: 200 * time.Millisecond},
		Store:     importer.NewStore(pool),
		Cache:     cache,
		Enrich:    enrich,
	})
	if err != nil {
		log.Fatalf("import : %v", err)
	}
	log.Printf("terminé : %d candidats, %d importés, %d à jour, %d rejetés (qualité), %d sautés (pannes), %d tuiles en échec, %d purgés",
		stats.Candidates, stats.Imported, stats.UpToDate, stats.Rejected,
		stats.SkippedErrors, stats.TilesFailed, stats.Purged)
}
