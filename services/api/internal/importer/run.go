package importer

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"enpleinair/api/internal/seed"
)

// Mêmes paramètres d'échantillonnage que le seed pilote.
const (
	sampleStepM = 100
	hysteresisM = 10
	profileSize = 100
	tileDegDflt = 0.5
	// upsertAttempts : tentatives totales d'UpsertTrail avant d'abandonner
	// (1 essai + 2 reprises). Une base vraiment morte doit toujours
	// arrêter le run — seule une panne transitoire est absorbée.
	upsertAttempts = 3
)

// RelationsFetcher fournit les relations de randonnée d'une tuile
// (OverpassTiles en prod, fake en test). key identifie la tuile pour le
// cache et les logs.
type RelationsFetcher interface {
	Relations(ctx context.Context, key string, b BBox) ([]Relation, error)
}

// ElevationFetcher fournit l'altitude de chaque point échantillonné.
type ElevationFetcher interface {
	Elevations(ctx context.Context, points []seed.Point) ([]float64, error)
}

// TrailStore écrit le catalogue (Store en prod, fake en test).
type TrailStore interface {
	UpsertTrail(ctx context.Context, in TrailInput) (string, error)
	PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error)
}

// EnrichFunc calcule bivouacs et POI d'un sentier fraîchement écrit.
// Best-effort : elle logge ses échecs et ne bloque jamais l'import.
type EnrichFunc func(ctx context.Context, trailID string, samples []seed.Point, dists, elevations []float64)

// Config câble le pipeline. Cache nil = pas de reprise ; Enrich nil = pas
// d'enrichissement (tests).
type Config struct {
	Massifs   []Massif
	TileDeg   float64 // 0 = 0,5°
	Relations RelationsFetcher
	Elevation ElevationFetcher
	Store     TrailStore
	Cache     *Cache
	Enrich    EnrichFunc
	// Scope isole les marqueurs de reprise (fait/<scope>/<id>.json) par
	// base cible. Vide (défaut, tests existants) = fait/<id>.json, le
	// comportement historique. Sans ça, un run local puis un run prod
	// partageant le même -cache verraient toutes les relations "à jour"
	// et n'écriraient jamais rien en prod. Les caches Overpass et
	// altimétrie restent, eux, partagés (indépendants de la base cible) :
	// seul Scope s'applique aux marqueurs "fait/…".
	Scope string
	// RetryDelay : délai avant la 2e tentative d'UpsertTrail après une
	// erreur transitoire (la 3e attend 4× ce délai, cf upsertAttempts).
	// Zéro (défaut, tests) = pas d'attente ; cmd/import-trails passe
	// explicitement 2*time.Second en prod.
	RetryDelay time.Duration
}

// Stats résume un run pour le log final.
type Stats struct {
	Candidates    int // relations distinctes vues
	Imported      int // écrites (insert ou update)
	UpToDate      int // sautées : marqueur de reprise intact
	Rejected      int // écartées par la barre de qualité (purgeables)
	SkippedErrors int // sautées pour panne amont (protégées de la purge)
	TilesFailed   int // tuiles abandonnées (purge alors sautée)
	Purged        int // sentiers catalogue soft-supprimés
}

// Run déroule l'import massif par massif, tuile par tuile, puis purge le
// catalogue des zones couvertes — seulement si aucune tuile n'a échoué.
func Run(ctx context.Context, cfg Config) (Stats, error) {
	tileDeg := cfg.TileDeg
	if tileDeg == 0 {
		tileDeg = tileDegDflt
	}
	var st Stats
	seen := map[int64]bool{}
	var kept []int64
	for _, m := range cfg.Massifs {
		tiles := AlignedTiles(m.Box, tileDeg)
		log.Printf("massif %s : %d tuiles", m.Key, len(tiles))
		for _, tile := range tiles {
			if err := ctx.Err(); err != nil {
				return st, err
			}
			// Clé sans le massif : deux massifs qui se recouvrent (Jura/
			// Alpes) partagent la tuile, donc son cache.
			key := fmt.Sprintf("%.2f_%.2f", tile.MinLat, tile.MinLng)
			rels, err := cfg.Relations.Relations(ctx, key, tile)
			if err != nil {
				st.TilesFailed++
				log.Printf("  tuile %s abandonnée : %v", key, err)
				continue
			}
			for _, rel := range rels {
				if seen[rel.ID] {
					continue
				}
				seen[rel.ID] = true
				st.Candidates++
				keep, err := importOne(ctx, cfg, rel, &st)
				if err != nil {
					return st, err // erreur DB : inutile de continuer
				}
				if keep {
					kept = append(kept, rel.ID)
				}
			}
		}
	}
	if st.TilesFailed > 0 {
		log.Printf("purge sautée : %d tuiles en échec — relancer l'import pour compléter", st.TilesFailed)
		return st, nil
	}
	boxes := make([]BBox, len(cfg.Massifs))
	for i, m := range cfg.Massifs {
		boxes[i] = m.Box
	}
	n, err := cfg.Store.PurgeMissing(ctx, boxes, kept)
	if err != nil {
		return st, fmt.Errorf("purge : %w", err)
	}
	st.Purged = int(n)
	return st, nil
}

// importOne traite une relation. keep = true si elle doit être protégée de
// la purge (importée, à jour, ou sautée pour panne amont) ; false si la
// barre de qualité l'écarte. Seules les erreurs DB remontent.
func importOne(ctx context.Context, cfg Config, rel Relation, st *Stats) (bool, error) {
	name := strings.TrimSpace(rel.Tags["name"])
	if !IsHumanName(name) {
		st.Rejected++
		return false, nil
	}
	line, ok := seed.StitchWays(rel.Ways)
	if !ok {
		st.Rejected++
		log.Printf("  ignoré (tronçons discontinus) : %s", name)
		return false, nil
	}
	length := lineLength(line)
	if length < MinLengthM || length > MaxLengthM {
		st.Rejected++
		return false, nil
	}

	hash := relationHash(rel)
	markerKey := markerCacheKey(cfg.Scope, rel.ID)
	if cfg.Cache != nil {
		var prev string
		if hit, _ := cfg.Cache.Get(markerKey, &prev); hit && prev == hash {
			st.UpToDate++
			return true, nil
		}
	}

	samples, dists := seed.Resample(line, sampleStepM)
	elevations, err := cfg.Elevation.Elevations(ctx, samples)
	if err != nil {
		st.SkippedErrors++
		log.Printf("  altitude indisponible pour %s : %v", name, err)
		return true, nil // panne amont : ne pas purger l'existant
	}
	ascent, descent := seed.AscentDescent(elevations, hysteresisM)
	if !PlausibleAscent(length, ascent) {
		st.Rejected++
		log.Printf("  ignoré (D+ invraisemblable : %.0f m sur %.1f km) : %s", ascent, length/1000, name)
		return false, nil
	}
	duration := seed.DurationDIN33466(length, ascent, descent)
	effort := seed.EffortLevel(length, ascent)
	profile := buildProfile(dists, elevations, profileSize)

	id, err := upsertWithRetry(ctx, cfg, name, TrailInput{
		OSMID: rel.ID, Name: name,
		Ref:         CleanRef(rel.Tags["ref"]),
		Description: strings.TrimSpace(rel.Tags["description"]),
		Line:        line, LengthM: length, AscentM: ascent, DescentM: descent,
		DurationMin: duration, Effort: effort, Profile: profile,
	})
	if err != nil {
		return false, err
	}
	if cfg.Enrich != nil {
		cfg.Enrich(ctx, id, samples, dists, elevations)
	}
	if cfg.Cache != nil {
		_ = cfg.Cache.Put(markerKey, hash)
	}
	st.Imported++
	log.Printf("  ✓ %s — %.1f km, +%.0f m, -%.0f m, %d min, effort %d",
		name, length/1000, ascent, descent, duration, effort)
	return true, nil
}

// upsertWithRetry appelle Store.UpsertTrail avec jusqu'à upsertAttempts
// tentatives : une erreur DB transitoire (coupure réseau, pool saturé…) ne
// doit pas tuer un run nocturne entier. Backoff 2s puis 8s avec
// cfg.RetryDelay comme unité (0 en test = instantané). L'erreur reste
// fatale une fois les tentatives épuisées — une base vraiment morte doit
// arrêter le run.
func upsertWithRetry(ctx context.Context, cfg Config, name string, in TrailInput) (string, error) {
	var lastErr error
	for attempt := 0; attempt < upsertAttempts; attempt++ {
		if attempt > 0 {
			delay := cfg.RetryDelay
			if attempt == 2 {
				delay *= 4
			}
			log.Printf("  nouvel essai d'insertion pour %s (tentative %d/%d) après erreur : %v",
				name, attempt+1, upsertAttempts, lastErr)
			sleepCtx(ctx, delay)
			if err := ctx.Err(); err != nil {
				return "", err
			}
		}
		id, err := cfg.Store.UpsertTrail(ctx, in)
		if err == nil {
			return id, nil
		}
		lastErr = err
	}
	return "", fmt.Errorf("insertion de %s : %w", name, lastErr)
}

// markerCacheKey construit la clé du marqueur de reprise. scope vide
// reproduit la clé historique (fait/<id>.json) ; sinon elle est préfixée
// par le scope (fait/<scope>/<id>.json) pour isoler les marqueurs d'une
// base cible à l'autre tout en partageant le reste du cache disque.
func markerCacheKey(scope string, id int64) string {
	if scope == "" {
		return "fait/" + strconv.FormatInt(id, 10) + ".json"
	}
	return "fait/" + scope + "/" + strconv.FormatInt(id, 10) + ".json"
}

// relationHash empreinte le contenu utile d'une relation : géométrie et
// métadonnées. Marqueur intact = rien à refaire au run suivant.
func relationHash(rel Relation) string {
	h := sha256.New()
	fmt.Fprintf(h, "%d|%s|%s|%s|", rel.ID, rel.Tags["name"], rel.Tags["ref"], rel.Tags["description"])
	for _, w := range rel.Ways {
		for _, p := range w {
			fmt.Fprintf(h, "%.6f,%.6f;", p.Lat, p.Lng)
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

func lineLength(line []seed.Point) float64 {
	total := 0.0
	for i := 1; i < len(line); i++ {
		total += seed.HaversineM(line[i-1], line[i])
	}
	return total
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
