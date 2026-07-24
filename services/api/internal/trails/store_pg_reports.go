package trails

import (
	"context"
	"strconv"
	"time"
)

// Report : un signalement tel que présenté à la modération, joint au sentier
// visé (le sentier peut avoir été supprimé entre-temps — le signalement reste
// dans la file tant qu'il n'est pas clos).
type Report struct {
	ID           string     `json:"id"`
	Reason       string     `json:"reason"`
	Comment      string     `json:"comment"`
	Status       string     `json:"status"`
	CreatedAt    time.Time  `json:"createdAt"`
	ResolvedAt   *time.Time `json:"resolvedAt,omitempty"`
	ReporterID   *string    `json:"reporterId,omitempty"`
	TrailID      string     `json:"trailId"`
	TrailSlug    string     `json:"trailSlug"`
	TrailName    string     `json:"trailName"`
	TrailDeleted bool       `json:"trailDeleted"`
}

// CreateReport enregistre le signalement d'un sentier public.
//
// Trois issues : ErrNotFound (sentier inexistant, supprimé ou non public),
// ErrTooManyReports (fenêtre anti-spam dépassée), ou succès — y compris quand
// l'émetteur avait déjà un signalement ouvert sur ce sentier, auquel cas rien
// n'est inséré mais l'appel réussit (idempotence).
func (s *PgStore) CreateReport(ctx context.Context, slug, reporterID, reporterKey, reason, comment string) error {
	var recent int
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*) FROM trail_reports
		WHERE reporter_key = $1
		  AND created_at > now() - interval '`+strconv.Itoa(reportWindowHours)+` hour'`,
		reporterKey,
	).Scan(&recent); err != nil {
		return err
	}
	if recent >= maxReportsPerWindow {
		return ErrTooManyReports
	}

	tag, err := s.pool.Exec(ctx, `
		INSERT INTO trail_reports (trail_id, reporter_id, reporter_key, reason, comment)
		SELECT t.id, NULLIF($2, '')::uuid, $3, $4, $5
		FROM trails t
		WHERE t.slug = $1 AND t.deleted_at IS NULL AND t.visibility = 'public'
		ON CONFLICT (trail_id, reporter_key) WHERE status = 'open' DO NOTHING`,
		slug, reporterID, reporterKey, reason, comment)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		// Rien inséré : soit le sentier n'est pas signalable, soit l'émetteur
		// avait déjà un signalement ouvert dessus (cas normal, silencieux).
		var exists bool
		if err := s.pool.QueryRow(ctx, `
			SELECT EXISTS (SELECT 1 FROM trails
				WHERE slug = $1 AND deleted_at IS NULL AND visibility = 'public')`,
			slug,
		).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return ErrNotFound
		}
	}
	return nil
}

// ListReports alimente la file de modération. status vaut "open", "resolved",
// "rejected" ou "all". Le sentier visé est joint sans filtrer sur deleted_at :
// un signalement traité par suppression doit rester lisible jusqu'à sa clôture.
func (s *PgStore) ListReports(ctx context.Context, status string, limit, offset int) ([]Report, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT r.id, r.reason, r.comment, r.status, r.created_at, r.resolved_at,
			r.reporter_id, t.id, t.slug, t.name, (t.deleted_at IS NOT NULL)
		FROM trail_reports r JOIN trails t ON t.id = r.trail_id
		WHERE ($1 = 'all' OR r.status = $1)
		ORDER BY r.created_at DESC, r.id
		LIMIT $2 OFFSET $3`,
		status, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Report{}
	for rows.Next() {
		var rep Report
		if err := rows.Scan(&rep.ID, &rep.Reason, &rep.Comment, &rep.Status,
			&rep.CreatedAt, &rep.ResolvedAt, &rep.ReporterID,
			&rep.TrailID, &rep.TrailSlug, &rep.TrailName, &rep.TrailDeleted); err != nil {
			return nil, err
		}
		out = append(out, rep)
	}
	return out, rows.Err()
}

// UpdateReportStatus clôt un signalement ouvert. Un signalement déjà clos est
// ErrNotFound : deux modérateurs ne doivent pas se marcher dessus en silence.
func (s *PgStore) UpdateReportStatus(ctx context.Context, reportID, status string) error {
	tag, err := s.pool.Exec(ctx, `
		UPDATE trail_reports SET status = $2, resolved_at = now()
		WHERE id = $1 AND status = 'open'`,
		reportID, status)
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
