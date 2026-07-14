package trails

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"enpleinair/api/internal/seed"
)

// UserTrailSummary est une trace importée par un utilisateur, en version liste.
type UserTrailSummary struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	Ref            *string   `json:"ref,omitempty"`
	LengthM        int       `json:"lengthM"`
	AscentM        *int      `json:"ascentM,omitempty"`
	DurationEstMin *int      `json:"durationEstMin,omitempty"`
	EffortLevel    *int      `json:"effortLevel,omitempty"`
	CreatedAt      time.Time `json:"createdAt"`
	// Point de départ du tracé — alimente les marqueurs de la carte.
	StartLat *float64 `json:"startLat,omitempty"`
	StartLng *float64 `json:"startLng,omitempty"`
}

// UserTrailDetail ajoute le tracé complet et l'enrichissement (profil,
// suggestions de bivouac, POI eau/camp calculés à l'import).
type UserTrailDetail struct {
	UserTrailSummary
	Description      string          `json:"description"`
	DescentM         *int            `json:"descentM,omitempty"`
	GeometryGeoJSON  json.RawMessage `json:"geometry"`
	ElevationProfile [][2]float64    `json:"elevationProfile,omitempty"`
	BivouacSpots     []BivouacSpot   `json:"bivouacSpots"`
	Pois             []TrailPoi      `json:"pois"`
}

// NewUserTrail porte les données prêtes à insérer (tracé parsé + enrichissement).
type NewUserTrail struct {
	Name         string
	Ref          string
	Description  string
	Points       []seed.Point
	Enrichment   Enrichment
	BivouacSpots []BivouacSpot
	Pois         []TrailPoi
}

// isInvalidUUID : un id malformé dans l'URL n'est pas une erreur interne,
// c'est une ressource introuvable (code Postgres 22P02).
func isInvalidUUID(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "22P02"
}

// InsertUserTrail crée une trace privée pour ownerID et renvoie son détail.
func (s *PgStore) InsertUserTrail(ctx context.Context, ownerID string, t NewUserTrail) (UserTrailDetail, error) {
	var wkt strings.Builder
	wkt.WriteString("MULTILINESTRING((")
	for i, p := range t.Points {
		if i > 0 {
			wkt.WriteString(",")
		}
		fmt.Fprintf(&wkt, "%.6f %.6f", p.Lng, p.Lat)
	}
	wkt.WriteString("))")

	profileJSON, err := json.Marshal(t.Enrichment.Profile)
	if err != nil {
		return UserTrailDetail{}, err
	}
	spotsJSON, err := json.Marshal(nonNil(t.BivouacSpots))
	if err != nil {
		return UserTrailDetail{}, err
	}
	poisJSON, err := json.Marshal(nonNil(t.Pois))
	if err != nil {
		return UserTrailDetail{}, err
	}

	var id string
	err = s.pool.QueryRow(ctx, `
		INSERT INTO user_trails (user_id, name, ref, description, geom,
			length_m, ascent_m, descent_m, duration_est_min, effort_level,
			elevation_profile, bivouac_spots, pois)
		VALUES ($1, $2, NULLIF($3, ''), $4, ST_GeomFromText($5, 4326),
			$6, $7, $8, $9, $10, $11, $12, $13)
		RETURNING id`,
		ownerID, t.Name, t.Ref, t.Description, wkt.String(),
		t.Enrichment.LengthM, t.Enrichment.AscentM, t.Enrichment.DescentM,
		t.Enrichment.DurationMin, t.Enrichment.EffortLevel,
		profileJSON, spotsJSON, poisJSON,
	).Scan(&id)
	if err != nil {
		return UserTrailDetail{}, fmt.Errorf("insertion : %w", err)
	}
	return s.GetUserTrail(ctx, ownerID, id)
}

// userTrailsMax borne la liste (durcissement : pas de pagination UI, mais
// jamais une réponse non bornée) — même choix que les sentiers sauvegardés.
const userTrailsMax = 200

// ListUserTrails renvoie les traces de l'utilisateur, des plus récentes aux
// plus anciennes. Bornée à userTrailsMax.
func (s *PgStore) ListUserTrails(ctx context.Context, ownerID string) ([]UserTrailSummary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, name, ref, length_m, ascent_m, duration_est_min, effort_level,
			created_at,
			ST_Y(ST_StartPoint(ST_GeometryN(geom, 1))),
			ST_X(ST_StartPoint(ST_GeometryN(geom, 1)))
		FROM user_trails
		WHERE user_id = $1 AND deleted_at IS NULL
		ORDER BY created_at DESC, id
		LIMIT `+strconv.Itoa(userTrailsMax),
		ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []UserTrailSummary{}
	for rows.Next() {
		var u UserTrailSummary
		if err := rows.Scan(&u.ID, &u.Name, &u.Ref, &u.LengthM, &u.AscentM,
			&u.DurationEstMin, &u.EffortLevel, &u.CreatedAt,
			&u.StartLat, &u.StartLng); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// GetUserTrail renvoie le détail d'une trace de l'utilisateur. La ressource
// d'autrui (ou un id malformé) est indiscernable d'une inexistante : ErrNotFound.
func (s *PgStore) GetUserTrail(ctx context.Context, ownerID, id string) (UserTrailDetail, error) {
	var d UserTrailDetail
	var geo, profile, spots, pois []byte
	err := s.pool.QueryRow(ctx, `
		SELECT id, name, ref, length_m, ascent_m, duration_est_min, effort_level,
			created_at,
			ST_Y(ST_StartPoint(ST_GeometryN(geom, 1))),
			ST_X(ST_StartPoint(ST_GeometryN(geom, 1))),
			description, descent_m, ST_AsGeoJSON(geom),
			elevation_profile, bivouac_spots, pois
		FROM user_trails
		WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
		id, ownerID,
	).Scan(&d.ID, &d.Name, &d.Ref, &d.LengthM, &d.AscentM,
		&d.DurationEstMin, &d.EffortLevel, &d.CreatedAt,
		&d.StartLat, &d.StartLng,
		&d.Description, &d.DescentM, &geo, &profile, &spots, &pois)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return UserTrailDetail{}, ErrNotFound
	}
	if err != nil {
		return UserTrailDetail{}, err
	}
	d.GeometryGeoJSON = geo
	if len(profile) > 0 {
		if err := json.Unmarshal(profile, &d.ElevationProfile); err != nil {
			return UserTrailDetail{}, err
		}
	}
	d.BivouacSpots = []BivouacSpot{}
	if len(spots) > 0 {
		if err := json.Unmarshal(spots, &d.BivouacSpots); err != nil {
			return UserTrailDetail{}, err
		}
	}
	d.Pois = []TrailPoi{}
	if len(pois) > 0 {
		if err := json.Unmarshal(pois, &d.Pois); err != nil {
			return UserTrailDetail{}, err
		}
	}
	return d, nil
}

// DeleteUserTrail efface (soft delete) une trace de l'utilisateur ; ErrNotFound
// si elle n'existe pas ou appartient à quelqu'un d'autre.
func (s *PgStore) DeleteUserTrail(ctx context.Context, ownerID, id string) error {
	tag, err := s.pool.Exec(ctx,
		`UPDATE user_trails SET deleted_at = now()
		 WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
		id, ownerID)
	if isInvalidUUID(err) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// UpdateUserTrailEnrichment remplace les suggestions de bivouac et les POI d'une
// trace de l'utilisateur (recalcul). ErrNotFound si elle n'existe pas ou
// appartient à quelqu'un d'autre.
func (s *PgStore) UpdateUserTrailEnrichment(ctx context.Context, ownerID, id string, spots []BivouacSpot, pois []TrailPoi) error {
	spotsJSON, err := json.Marshal(nonNil(spots))
	if err != nil {
		return err
	}
	poisJSON, err := json.Marshal(nonNil(pois))
	if err != nil {
		return err
	}
	tag, err := s.pool.Exec(ctx, `
		UPDATE user_trails SET bivouac_spots = $3, pois = $4
		WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
		id, ownerID, spotsJSON, poisJSON)
	if isInvalidUUID(err) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// nonNil garantit un tableau JSON `[]` plutôt que `null` pour une slice vide.
func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
