package trails

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"enpleinair/api/internal/seed"
)

// ManualTrail est un sentier créé sans identifiant OSM : soit par un
// administrateur (catalogue public, OwnerID nil), soit importé par un
// utilisateur (OwnerID renseigné, Visibility "private" par défaut).
type ManualTrail struct {
	Name            string
	Ref             string
	Description     string
	Slug            string
	Points          []seed.Point
	TechnicityLevel *int
	RiskLevel       *int
	Enrichment      Enrichment
	// OwnerID nil = catalogue OSM/admin ; renseigné = trace d'un utilisateur.
	OwnerID *string
	// Visibility "public" (défaut) ou "private". Vide ⇒ "public".
	Visibility string
	// EnrichmentStatus "pending" quand l'enrichissement (eau, bivouacs) part
	// en tâche de fond après l'import. Vide ⇒ "done" (admin : synchrone).
	EnrichmentStatus string
}

func (s *PgStore) InsertManual(ctx context.Context, t ManualTrail) (Detail, error) {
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
		return Detail{}, err
	}

	visibility := t.Visibility
	if visibility == "" {
		visibility = "public"
	}
	enrichmentStatus := t.EnrichmentStatus
	if enrichmentStatus == "" {
		enrichmentStatus = "done"
	}

	var id string
	err = s.pool.QueryRow(ctx, `
		INSERT INTO trails (slug, name, ref, description, geom, geom_simplified,
			length_m, ascent_m, descent_m, duration_est_min, effort_level,
			technicity_level, risk_level, elevation_profile, owner_id, visibility,
			enrichment_status)
		VALUES ($1, $2, NULLIF($3, ''), $4,
			ST_GeomFromText($5, 4326),
			ST_SimplifyPreserveTopology(ST_GeomFromText($5, 4326), 0.00005),
			$6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
		RETURNING id`,
		t.Slug, t.Name, t.Ref, t.Description, wkt.String(),
		t.Enrichment.LengthM, t.Enrichment.AscentM, t.Enrichment.DescentM,
		t.Enrichment.DurationMin, t.Enrichment.EffortLevel,
		t.TechnicityLevel, t.RiskLevel, profileJSON, t.OwnerID, visibility,
		enrichmentStatus,
	).Scan(&id)
	if err != nil {
		return Detail{}, fmt.Errorf("insertion : %w", err)
	}
	// Recharge avec le propriétaire comme viewer : une trace privée fraîchement
	// insérée doit rester lisible par son créateur.
	viewer := ""
	if t.OwnerID != nil {
		viewer = *t.OwnerID
	}
	return s.GetBySlug(ctx, t.Slug, viewer)
}

// TrailPatch est une mise à jour partielle (nil = champ inchangé).
type TrailPatch struct {
	Name            *string
	Ref             *string
	Description     *string
	TechnicityLevel *int
	RiskLevel       *int
}

func (s *PgStore) UpdateTrail(ctx context.Context, id string, patch TrailPatch) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE trails SET
			name = COALESCE($2, name),
			ref = COALESCE($3, ref),
			description = COALESCE($4, description),
			technicity_level = COALESCE($5, technicity_level),
			risk_level = COALESCE($6, risk_level)
		WHERE id = $1 AND deleted_at IS NULL`,
		id, patch.Name, patch.Ref, patch.Description,
		patch.TechnicityLevel, patch.RiskLevel)
	if isInvalidUUID(err) {
		// Un id malformé n'est pas une erreur interne : ressource introuvable.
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

// DeleteTrail retire un sentier du catalogue par soft-delete : on pose
// deleted_at plutôt qu'un DELETE physique, qui détruirait en cascade les
// données liées (checkpoints, trips, favoris). Les lectures filtrent déjà
// deleted_at IS NULL, donc le sentier disparaît immédiatement.
func (s *PgStore) DeleteTrail(ctx context.Context, id string) error {
	tag, err := s.pool.Exec(ctx,
		`UPDATE trails SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`, id)
	if isInvalidUUID(err) {
		// Un id malformé n'est pas une erreur interne : ressource introuvable.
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
