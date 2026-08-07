package trails

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// MineDetail est le détail d'une trace importée renvoyé par les routes
// /me/trails : le sentier (forme catalogue, avec propriétaire et visibilité)
// plus son enrichissement (suggestions de bivouac + POI eau/camp), pour que le
// client affiche immédiatement les marqueurs après import ou recalcul.
type MineDetail struct {
	Detail
	BivouacSpots []BivouacSpot `json:"bivouacSpots"`
	Pois         []TrailPoi    `json:"pois"`
}

// MinePatch est une mise à jour partielle d'une trace du propriétaire
// (nil = champ inchangé). Sert surtout à basculer la visibilité.
type MinePatch struct {
	Visibility  *string
	Name        *string
	Ref         *string
	Description *string
}

// isInvalidUUID : un id malformé dans l'URL n'est pas une erreur interne,
// c'est une ressource introuvable (code Postgres 22P02).
func isInvalidUUID(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "22P02"
}

// userTrailsMax borne la liste des traces d'un utilisateur (durcissement : pas
// de pagination UI, mais jamais une réponse non bornée).
const userTrailsMax = 200

// ListMine renvoie les traces importées par ownerID (publiques comme privées),
// des plus récentes aux plus anciennes. C'est la liste « Mes traces ».
func (s *PgStore) ListMine(ctx context.Context, ownerID string) ([]Summary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT `+summaryColumns+`
		FROM trails t
		WHERE t.owner_id = $1 AND t.deleted_at IS NULL
		ORDER BY t.imported_at DESC, t.id
		LIMIT `+strconv.Itoa(userTrailsMax),
		ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Summary{}
	for rows.Next() {
		item, err := scanSummary(rows, false)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

// GetMine renvoie le détail d'une trace appartenant à ownerID, adressée par son
// id. La trace d'autrui (ou un id malformé) est indiscernable d'une
// inexistante : ErrNotFound.
func (s *PgStore) GetMine(ctx context.Context, ownerID, id string) (Detail, error) {
	var d Detail
	var geo, profile []byte
	err := s.pool.QueryRow(ctx, `
		SELECT t.id, t.slug, t.name, t.ref, t.length_m, t.ascent_m,
			t.duration_est_min, t.effort_level, t.visibility, t.owner_id, t.is_loop,
			t.description, t.descent_m, t.technicity_level, t.risk_level,
			ST_AsGeoJSON(t.geom), t.elevation_profile, t.enrichment_status
		FROM trails t
		WHERE t.id = $1 AND t.owner_id = $2 AND t.deleted_at IS NULL`,
		id, ownerID,
	).Scan(&d.ID, &d.Slug, &d.Name, &d.Ref, &d.LengthM, &d.AscentM,
		&d.DurationEstMin, &d.EffortLevel, &d.Visibility, &d.OwnerID, &d.IsLoop,
		&d.Description, &d.DescentM, &d.TechnicityLevel, &d.RiskLevel,
		&geo, &profile, &d.EnrichmentStatus)
	if errors.Is(err, pgx.ErrNoRows) || isInvalidUUID(err) {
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

// SoftDeleteMine efface (soft delete) une trace du propriétaire ; ErrNotFound
// si elle n'existe pas, est déjà supprimée, ou appartient à quelqu'un d'autre.
func (s *PgStore) SoftDeleteMine(ctx context.Context, ownerID, id string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE trails SET deleted_at = now()
		WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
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

// SetEnrichmentStatus pose le statut de l'enrichissement en tâche de fond
// ("pending" → "done"/"failed"). Best effort côté appelant : la trace a pu
// être supprimée entre-temps, ce n'est pas une erreur.
func (s *PgStore) SetEnrichmentStatus(ctx context.Context, trailID, status string) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE trails SET enrichment_status = $2 WHERE id = $1`, trailID, status)
	return err
}

// UpdateMine applique une mise à jour partielle à une trace du propriétaire
// (visibilité, nom, ref, description). ErrNotFound si elle n'existe pas ou
// appartient à quelqu'un d'autre.
func (s *PgStore) UpdateMine(ctx context.Context, ownerID, id string, patch MinePatch) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE trails SET
			visibility = COALESCE($3, visibility),
			name = COALESCE(NULLIF($4, ''), name),
			ref = COALESCE(NULLIF($5, ''), ref),
			description = COALESCE($6, description)
		WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
		id, ownerID, patch.Visibility, patch.Name, patch.Ref, patch.Description)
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
