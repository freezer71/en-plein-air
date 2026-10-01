// Backfill des communes de départ : cherche la commune (contours ADMIN
// EXPRESS de l'IGN) qui contient le premier point de chaque sentier du
// catalogue qui n'a pas encore de commune. Idempotent : à relancer après
// chaque import.
//
//	DATABASE_URL=postgres://... go run ./cmd/backfill-communes
package main

import (
	"context"
	"log"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/geocode"
	"enpleinair/api/internal/trails"
)

// pause entre deux appels : ~20 req/s, sous la limite publique de la
// Géoplateforme (50 req/s).
const pause = 50 * time.Millisecond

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
	ign := &geocode.IGN{}

	// Catalogue uniquement : le départ d'une trace utilisateur ne doit pas
	// partir chez un tiers (domicile possible).
	rows, err := pool.Query(ctx, `
		SELECT id, slug,
			ST_Y(ST_StartPoint(ST_GeometryN(geom, 1))),
			ST_X(ST_StartPoint(ST_GeometryN(geom, 1)))
		FROM trails
		WHERE owner_id IS NULL AND deleted_at IS NULL AND start_commune IS NULL
		ORDER BY slug`)
	if err != nil {
		log.Fatalf("liste des sentiers : %v", err)
	}
	type trail struct {
		id, slug string
		lat, lng float64
	}
	var list []trail
	for rows.Next() {
		var t trail
		if err := rows.Scan(&t.id, &t.slug, &t.lat, &t.lng); err != nil {
			log.Fatalf("scan : %v", err)
		}
		list = append(list, t)
	}
	rows.Close()

	found, abroad, failed := 0, 0, 0
	for _, t := range list {
		time.Sleep(pause)
		c, err := ign.CommuneAt(ctx, t.lat, t.lng)
		if err != nil {
			// Indisponibilité passagère : le sentier sera repris au prochain
			// passage (start_commune reste NULL).
			log.Printf("  %s : géocodage échoué : %v", t.slug, err)
			failed++
			continue
		}
		if c == nil {
			abroad++
			continue
		}
		if err := store.SetStartCommune(ctx, t.id, c.Name, c.DepartementCode); err != nil {
			log.Printf("  %s : enregistrement échoué : %v", t.slug, err)
			failed++
			continue
		}
		found++
	}
	log.Printf("%d sentiers : %d communes trouvées, %d départs hors de France, %d échecs",
		len(list), found, abroad, failed)
}
