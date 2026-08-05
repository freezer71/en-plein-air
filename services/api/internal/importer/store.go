package importer

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/seed"
)

// TrailInput est un sentier prêt à écrire : géométrie assemblée, stats et
// profil calculés, métadonnées déjà nettoyées (CleanRef, description).
type TrailInput struct {
	OSMID       int64
	Name        string
	Ref         string
	Description string
	Line        []seed.Point
	LengthM     float64
	AscentM     float64
	DescentM    float64
	DurationMin int
	Effort      int
	Profile     [][2]float64
}

// Store écrit le catalogue importé (sentiers OSM, owner_id NULL).
type Store struct {
	Pool *pgxpool.Pool
}

func NewStore(pool *pgxpool.Pool) *Store { return &Store{Pool: pool} }

// UpsertTrail insère ou met à jour par osm_relation_id, et lève un
// éventuel soft-delete : un sentier purgé à tort (ou revenu dans OSM)
// réapparaît au run suivant.
func (s *Store) UpsertTrail(ctx context.Context, in TrailInput) (string, error) {
	var wkt strings.Builder
	wkt.WriteString("MULTILINESTRING((")
	for i, p := range in.Line {
		if i > 0 {
			wkt.WriteString(",")
		}
		fmt.Fprintf(&wkt, "%.6f %.6f", p.Lng, p.Lat)
	}
	wkt.WriteString("))")

	profileJSON, err := json.Marshal(in.Profile)
	if err != nil {
		return "", err
	}

	var id string
	err = s.Pool.QueryRow(ctx, `
		INSERT INTO trails (osm_relation_id, slug, name, ref, description,
			geom, geom_simplified,
			length_m, ascent_m, descent_m, duration_est_min, effort_level, elevation_profile)
		VALUES ($1, $2, $3, NULLIF($4, ''), $5,
			ST_GeomFromText($6, 4326),
			ST_SimplifyPreserveTopology(ST_GeomFromText($6, 4326), 0.00005),
			$7, $8, $9, $10, $11, $12)
		ON CONFLICT (osm_relation_id) DO UPDATE SET
			slug = EXCLUDED.slug, name = EXCLUDED.name, ref = EXCLUDED.ref,
			description = EXCLUDED.description,
			geom = EXCLUDED.geom, geom_simplified = EXCLUDED.geom_simplified,
			length_m = EXCLUDED.length_m, ascent_m = EXCLUDED.ascent_m,
			descent_m = EXCLUDED.descent_m, duration_est_min = EXCLUDED.duration_est_min,
			effort_level = EXCLUDED.effort_level, elevation_profile = EXCLUDED.elevation_profile,
			deleted_at = NULL, imported_at = now()
		RETURNING id`,
		in.OSMID, Slugify(in.Name, in.OSMID), in.Name, in.Ref, in.Description, wkt.String(),
		int(in.LengthM), int(in.AscentM), int(in.DescentM), in.DurationMin, in.Effort, profileJSON).Scan(&id)
	return id, err
}

// PurgeMissing soft-supprime les sentiers catalogue des zones couvertes
// absents du dernier import complet. kept vide : refus (une panne amont
// généralisée ne doit pas vider un massif).
func (s *Store) PurgeMissing(ctx context.Context, boxes []BBox, kept []int64) (int64, error) {
	if len(boxes) == 0 || len(kept) == 0 {
		return 0, nil
	}
	var sb strings.Builder
	args := []any{kept}
	sb.WriteString(`
		UPDATE trails SET deleted_at = now()
		WHERE owner_id IS NULL AND osm_relation_id IS NOT NULL AND deleted_at IS NULL
		  AND NOT (osm_relation_id = ANY($1)) AND (`)
	for i, b := range boxes {
		if i > 0 {
			sb.WriteString(" OR ")
		}
		n := len(args)
		fmt.Fprintf(&sb, "ST_Intersects(geom, ST_MakeEnvelope($%d,$%d,$%d,$%d,4326))", n+1, n+2, n+3, n+4)
		args = append(args, b.MinLng, b.MinLat, b.MaxLng, b.MaxLat)
	}
	sb.WriteString(")")
	tag, err := s.Pool.Exec(ctx, sb.String(), args...)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}
