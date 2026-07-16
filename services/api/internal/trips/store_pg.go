package trips

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/trails"
)

var ErrNotFound = errors.New("trip introuvable")

// Trip est un trip multi-jours planifié : un sentier, un nombre de jours et
// les coupures d'étapes (alongM). Les étapes elles-mêmes sont dérivées côté
// client par @epa/core — le serveur ne stocke que la source de vérité.
type Trip struct {
	ID           string         `json:"id"`
	Trail        trails.Summary `json:"trail"`
	Days         int            `json:"days"`
	PartySize    int            `json:"partySize"`
	StartDate    *string        `json:"startDate,omitempty"`
	Cuts         []int          `json:"cuts"`
	CheckedItems []string       `json:"checkedItems"`
	CreatedAt    time.Time      `json:"createdAt"`
	UpdatedAt    time.Time      `json:"updatedAt"`
}

type PgStore struct {
	pool *pgxpool.Pool
}

func NewPgStore(pool *pgxpool.Pool) *PgStore { return &PgStore{pool: pool} }

const tripColumns = `
	tr.id, tr.days, tr.party_size, tr.start_date, tr.cuts, tr.checked_items,
	tr.created_at, tr.updated_at,
	t.id, t.slug, t.name, t.ref, t.length_m, t.ascent_m, t.duration_est_min,
	t.effort_level, t.visibility`

// La jointure rejoue la garde de visibilité à chaque lecture : un sentier
// supprimé (soft-delete) ou repassé en privé par un tiers disparaît des trips
// (on ne planifie que sur un sentier public ou sa propre trace privée).
const tripFrom = ` FROM trips tr JOIN trails t ON t.id = tr.trail_id
	AND t.deleted_at IS NULL
	AND (t.visibility = 'public' OR t.owner_id = tr.user_id) `

// tripsMax borne la liste des trips d'un utilisateur : jamais une réponse non
// bornée (cf. savedTrailsMax/userTrailsMax côté trails).
const tripsMax = 200

func scanTrip(row interface{ Scan(dest ...any) error }) (Trip, error) {
	var tr Trip
	var startDate *time.Time
	var cuts []int32
	if err := row.Scan(&tr.ID, &tr.Days, &tr.PartySize, &startDate, &cuts,
		&tr.CheckedItems, &tr.CreatedAt, &tr.UpdatedAt,
		&tr.Trail.ID, &tr.Trail.Slug, &tr.Trail.Name, &tr.Trail.Ref, &tr.Trail.LengthM,
		&tr.Trail.AscentM, &tr.Trail.DurationEstMin, &tr.Trail.EffortLevel,
		&tr.Trail.Visibility); err != nil {
		return Trip{}, err
	}
	if startDate != nil {
		s := startDate.Format("2006-01-02")
		tr.StartDate = &s
	}
	tr.Cuts = make([]int, len(cuts))
	for i, c := range cuts {
		tr.Cuts[i] = int(c)
	}
	if tr.CheckedItems == nil {
		tr.CheckedItems = []string{}
	}
	return tr, nil
}

func toInt32(values []int) []int32 {
	out := make([]int32, len(values))
	for i, v := range values {
		out[i] = int32(v)
	}
	return out
}

// isInvalidUUID : un id malformé dans l'URL n'est pas une erreur interne,
// c'est une ressource introuvable.
func isInvalidUUID(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "22P02"
}

// List renvoie les trips de userID, des plus récents aux plus anciens, bornés
// par limit/offset (tri stable par id pour une pagination sans saut ni doublon).
func (s *PgStore) List(ctx context.Context, userID string, limit, offset int) ([]Trip, error) {
	rows, err := s.pool.Query(ctx,
		`SELECT `+tripColumns+tripFrom+
			`WHERE tr.user_id = $1 ORDER BY tr.created_at DESC, tr.id LIMIT $2 OFFSET $3`,
		userID, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Trip{}
	for rows.Next() {
		tr, err := scanTrip(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, tr)
	}
	return out, rows.Err()
}

func (s *PgStore) Get(ctx context.Context, userID, tripID string) (Trip, error) {
	tr, err := scanTrip(s.pool.QueryRow(ctx,
		`SELECT `+tripColumns+tripFrom+`WHERE tr.id = $1 AND tr.user_id = $2`,
		tripID, userID))
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return Trip{}, ErrNotFound
	}
	return tr, err
}

// TrailLengthM : longueur du sentier, utilisée pour borner les coupures.
// viewerID doit être le propriétaire du trip : on ne peut planifier que sur un
// sentier public ou sur sa propre trace privée.
func (s *PgStore) TrailLengthM(ctx context.Context, trailID, viewerID string) (int, error) {
	var lengthM int
	err := s.pool.QueryRow(ctx, `
		SELECT length_m FROM trails
		WHERE id = $1 AND deleted_at IS NULL
		  AND (visibility = 'public' OR owner_id = NULLIF($2, '')::uuid)`,
		trailID, viewerID).Scan(&lengthM)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
		return 0, ErrNotFound
	}
	return lengthM, err
}

func (s *PgStore) Create(ctx context.Context, userID, trailID string, days, partySize int,
	startDate *string, cuts []int) (Trip, error) {
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO trips (user_id, trail_id, days, party_size, start_date, cuts)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id`,
		userID, trailID, days, partySize, startDate, toInt32(cuts)).Scan(&id)
	if err != nil {
		return Trip{}, err
	}
	return s.Get(ctx, userID, id)
}

// Update remplace l'état mutable complet (le handler a déjà fusionné le
// PATCH partiel avec l'existant et validé la cohérence jours/coupures).
func (s *PgStore) Update(ctx context.Context, userID, tripID string, days, partySize int,
	startDate *string, cuts []int, checkedItems []string) (Trip, error) {
	tag, err := s.pool.Exec(ctx, `
		UPDATE trips
		SET days = $1, party_size = $2, start_date = $3, cuts = $4,
			checked_items = $5, updated_at = now()
		WHERE id = $6 AND user_id = $7`,
		days, partySize, startDate, toInt32(cuts), checkedItems, tripID, userID)
	if isInvalidUUID(err) {
		return Trip{}, ErrNotFound
	}
	if err != nil {
		return Trip{}, err
	}
	if tag.RowsAffected() == 0 {
		return Trip{}, ErrNotFound
	}
	return s.Get(ctx, userID, tripID)
}

func (s *PgStore) Delete(ctx context.Context, userID, tripID string) error {
	tag, err := s.pool.Exec(ctx,
		`DELETE FROM trips WHERE id = $1 AND user_id = $2`, tripID, userID)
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
