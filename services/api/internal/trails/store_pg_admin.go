package trails

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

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
	// Visibility dépublie ("private") ou republie ("public") sans supprimer.
	// Vaut pour une trace d'utilisateur comme pour un sentier du catalogue —
	// ce dernier n'ayant pas de propriétaire, seul un admin peut le remettre
	// en public, en le retrouvant via ListAdminTrails(visibility private).
	Visibility *string
}

func (s *PgStore) UpdateTrail(ctx context.Context, id string, patch TrailPatch) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE trails SET
			name = COALESCE($2, name),
			ref = COALESCE($3, ref),
			description = COALESCE($4, description),
			technicity_level = COALESCE($5, technicity_level),
			risk_level = COALESCE($6, risk_level),
			visibility = COALESCE($7, visibility)
		WHERE id = $1 AND deleted_at IS NULL`,
		id, patch.Name, patch.Ref, patch.Description,
		patch.TechnicityLevel, patch.RiskLevel, patch.Visibility)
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

// AdminTrailSummary est une ligne de la vue d'administration du contenu.
// Volontairement distincte de Summary : elle porte l'auteur (email compris,
// réservé aux admins), la date d'ajout et la charge de modération, et n'a pas
// de notion de distance au viewer.
type AdminTrailSummary struct {
	ID   string `json:"id"`
	Slug string `json:"slug"`
	Name string `json:"name"`
	// Description : présente ici et pas seulement sur la fiche, parce qu'un
	// contenu dépublié n'est plus lisible publiquement — l'éditer depuis
	// l'administration partirait sinon d'un champ vide.
	Description      string    `json:"description"`
	Ref              *string   `json:"ref,omitempty"`
	LengthM          int       `json:"lengthM"`
	AscentM          *int      `json:"ascentM,omitempty"`
	EffortLevel      *int      `json:"effortLevel,omitempty"`
	Visibility       string    `json:"visibility"`
	OwnerID          *string   `json:"ownerId,omitempty"`
	OwnerEmail       *string   `json:"ownerEmail,omitempty"`
	OwnerDisplayName *string   `json:"ownerDisplayName,omitempty"`
	CreatedAt        time.Time `json:"createdAt"`
	EnrichmentStatus string    `json:"enrichmentStatus"`
	OpenReportsCount int       `json:"openReportsCount"`
}

// AdminTrailFilters : "all" (ou chaîne vide) = filtre inactif.
type AdminTrailFilters struct {
	// Source : "catalogue" (sans propriétaire), "utilisateurs" ou "all".
	Source     string
	Visibility string
	OwnerID    string
	Q          string
	Limit      int
	Offset     int
}

// ListAdminTrails alimente la vue d'administration du contenu. Contrairement à
// List, elle ne filtre ni sur la visibilité ni sur les auteurs masqués par le
// modérateur : un contenu à modérer ne doit jamais être invisible à cause des
// préférences de celui qui le modère.
//
// Le tri par date d'ajout ne s'appuie sur aucun index : c'est un tri en mémoire
// sur quelques milliers de lignes, négligeable et réservé aux admins.
func (s *PgStore) ListAdminTrails(ctx context.Context, f AdminTrailFilters) ([]AdminTrailSummary, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.slug, t.name, t.description, t.ref, t.length_m, t.ascent_m, t.effort_level,
			t.visibility, t.owner_id, u.email, u.display_name,
			t.imported_at, t.enrichment_status,
			(SELECT count(*) FROM trail_reports r
			  WHERE r.trail_id = t.id AND r.status = 'open')
		FROM trails t
		LEFT JOIN users u ON u.id = t.owner_id
		WHERE t.deleted_at IS NULL
		  AND ($1 = 'all'
			   OR ($1 = 'catalogue'    AND t.owner_id IS NULL)
			   OR ($1 = 'utilisateurs' AND t.owner_id IS NOT NULL))
		  AND ($2 = 'all' OR t.visibility = $2)
		  AND ($3 = ''    OR t.owner_id = NULLIF($3, '')::uuid)
		  AND ($4 = ''    OR t.name ILIKE '%' || $4 || '%')
		ORDER BY t.imported_at DESC, t.id
		LIMIT $5 OFFSET $6`,
		f.Source, f.Visibility, f.OwnerID, f.Q, f.Limit, f.Offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []AdminTrailSummary{}
	for rows.Next() {
		var t AdminTrailSummary
		if err := rows.Scan(&t.ID, &t.Slug, &t.Name, &t.Description, &t.Ref, &t.LengthM,
			&t.AscentM, &t.EffortLevel, &t.Visibility, &t.OwnerID,
			&t.OwnerEmail, &t.OwnerDisplayName, &t.CreatedAt,
			&t.EnrichmentStatus, &t.OpenReportsCount); err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, rows.Err()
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
