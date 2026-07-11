// Package trails expose le catalogue de sentiers : recherche autour d'un
// point, fiche détaillée avec tracé, et sentiers sauvegardés par utilisateur.
package trails

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNotFound = errors.New("sentier introuvable")

type Near struct {
	Lat float64
	Lng float64
}

type Summary struct {
	ID             string     `json:"id"`
	Slug           string     `json:"slug"`
	Name           string     `json:"name"`
	Ref            *string    `json:"ref,omitempty"`
	LengthM        int        `json:"lengthM"`
	AscentM        *int       `json:"ascentM,omitempty"`
	DurationEstMin *int       `json:"durationEstMin,omitempty"`
	EffortLevel    *int       `json:"effortLevel,omitempty"`
	DistanceM      *int       `json:"distanceM,omitempty"`
	SavedAt        *time.Time `json:"savedAt,omitempty"`
	// Point de départ du tracé — alimente les marqueurs de la carte.
	StartLat *float64 `json:"startLat,omitempty"`
	StartLng *float64 `json:"startLng,omitempty"`
}

type Detail struct {
	Summary
	Description      string          `json:"description"`
	DescentM         *int            `json:"descentM,omitempty"`
	TechnicityLevel  *int            `json:"technicityLevel,omitempty"`
	RiskLevel        *int            `json:"riskLevel,omitempty"`
	GeometryGeoJSON  json.RawMessage `json:"geometry"`
	ElevationProfile [][2]float64    `json:"elevationProfile,omitempty"`
}

type PgStore struct {
	pool *pgxpool.Pool
}

func NewPgStore(pool *pgxpool.Pool) *PgStore { return &PgStore{pool: pool} }

const summaryColumns = `t.id, t.slug, t.name, t.ref, t.length_m, t.ascent_m,
	t.duration_est_min, t.effort_level,
	ST_Y(ST_StartPoint(ST_GeometryN(t.geom_simplified, 1))),
	ST_X(ST_StartPoint(ST_GeometryN(t.geom_simplified, 1)))`

func scanSummary(row pgx.Rows, withDistance bool) (Summary, error) {
	var s Summary
	dest := []any{&s.ID, &s.Slug, &s.Name, &s.Ref, &s.LengthM, &s.AscentM,
		&s.DurationEstMin, &s.EffortLevel, &s.StartLat, &s.StartLng}
	if withDistance {
		dest = append(dest, &s.DistanceM)
	}
	err := row.Scan(dest...)
	return s, err
}

// List recherche des sentiers : triés par distance quand `near` est fourni,
// filtrés par nom (`q`) et par niveaux d'effort (`efforts`, vide = tous).
func (s *PgStore) List(ctx context.Context, near *Near, q string, efforts []int, limit int) ([]Summary, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	var rows pgx.Rows
	var err error
	if near != nil {
		rows, err = s.pool.Query(ctx, `
			SELECT `+summaryColumns+`,
				ST_Distance(t.geom_simplified::geography,
					ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int AS distance_m
			FROM trails t
			WHERE ($3 = '' OR t.name ILIKE '%' || $3 || '%')
			  AND (COALESCE(cardinality($4::int[]), 0) = 0 OR t.effort_level = ANY($4::int[]))
			ORDER BY t.geom_simplified <-> ST_SetSRID(ST_MakePoint($1, $2), 4326)
			LIMIT $5`,
			near.Lng, near.Lat, q, efforts, limit)
	} else {
		rows, err = s.pool.Query(ctx, `
			SELECT `+summaryColumns+`
			FROM trails t
			WHERE ($1 = '' OR t.name ILIKE '%' || $1 || '%')
			  AND (COALESCE(cardinality($2::int[]), 0) = 0 OR t.effort_level = ANY($2::int[]))
			ORDER BY t.name
			LIMIT $3`,
			q, efforts, limit)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Summary{}
	for rows.Next() {
		item, err := scanSummary(rows, near != nil)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (s *PgStore) GetBySlug(ctx context.Context, slug string) (Detail, error) {
	var d Detail
	var geo, profile []byte
	err := s.pool.QueryRow(ctx, `
		SELECT t.id, t.slug, t.name, t.ref, t.length_m, t.ascent_m,
			t.duration_est_min, t.effort_level,
			t.description, t.descent_m, t.technicity_level, t.risk_level,
			ST_AsGeoJSON(t.geom), t.elevation_profile
		FROM trails t WHERE t.slug = $1`,
		slug,
	).Scan(&d.ID, &d.Slug, &d.Name, &d.Ref, &d.LengthM, &d.AscentM,
		&d.DurationEstMin, &d.EffortLevel,
		&d.Description, &d.DescentM, &d.TechnicityLevel, &d.RiskLevel,
		&geo, &profile)
	if errors.Is(err, pgx.ErrNoRows) {
		return Detail{}, ErrNotFound
	}
	if err != nil {
		return Detail{}, err
	}
	d.GeometryGeoJSON = geo
	if len(profile) > 0 {
		if err := json.Unmarshal(profile, &d.ElevationProfile); err != nil {
			return Detail{}, err
		}
	}
	return d, nil
}

// Save ajoute un sentier aux sauvegardés (idempotent).
func (s *PgStore) Save(ctx context.Context, userID, trailID string) error {
	tag, err := s.pool.Exec(ctx, `
		INSERT INTO saved_trails (user_id, trail_id)
		SELECT $1, id FROM trails WHERE id = $2
		ON CONFLICT (user_id, trail_id) DO NOTHING`,
		userID, trailID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		// Soit déjà sauvegardé (ok), soit sentier inexistant : distinguer.
		var exists bool
		if err := s.pool.QueryRow(ctx,
			`SELECT EXISTS (SELECT 1 FROM trails WHERE id = $1)`, trailID,
		).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return ErrNotFound
		}
	}
	return nil
}

func (s *PgStore) Unsave(ctx context.Context, userID, trailID string) error {
	_, err := s.pool.Exec(ctx,
		`DELETE FROM saved_trails WHERE user_id = $1 AND trail_id = $2`,
		userID, trailID)
	return err
}

func (s *PgStore) ListSaved(ctx context.Context, userID string) ([]Summary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT `+summaryColumns+`, st.saved_at
		FROM saved_trails st JOIN trails t ON t.id = st.trail_id
		WHERE st.user_id = $1
		ORDER BY st.saved_at DESC`,
		userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Summary{}
	for rows.Next() {
		var s Summary
		if err := rows.Scan(&s.ID, &s.Slug, &s.Name, &s.Ref, &s.LengthM,
			&s.AscentM, &s.DurationEstMin, &s.EffortLevel,
			&s.StartLat, &s.StartLng, &s.SavedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}
