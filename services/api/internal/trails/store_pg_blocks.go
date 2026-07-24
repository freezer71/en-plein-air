package trails

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// BlockedAuthor : un auteur masqué par l'utilisateur courant. Seul l'identifiant
// opaque est exposé — l'app n'affiche jamais l'identité d'un contributeur.
type BlockedAuthor struct {
	OwnerID   string    `json:"ownerId"`
	BlockedAt time.Time `json:"blockedAt"`
}

// Codes PostgreSQL utiles : violation de clé étrangère (auteur inexistant) et
// violation de contrainte CHECK (masquage de soi-même).
const (
	pgForeignKeyViolation = "23503"
	pgCheckViolation      = "23514"
)

func (s *PgStore) BlockAuthor(ctx context.Context, userID, blockedOwnerID string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO author_blocks (user_id, blocked_owner_id)
		VALUES ($1, $2)
		ON CONFLICT (user_id, blocked_owner_id) DO NOTHING`,
		userID, blockedOwnerID)
	if isInvalidUUID(err) {
		return ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case pgCheckViolation:
			return ErrSelfBlock
		case pgForeignKeyViolation:
			return ErrNotFound
		}
	}
	return err
}

func (s *PgStore) UnblockAuthor(ctx context.Context, userID, blockedOwnerID string) error {
	_, err := s.pool.Exec(ctx,
		`DELETE FROM author_blocks WHERE user_id = $1 AND blocked_owner_id = $2`,
		userID, blockedOwnerID)
	if isInvalidUUID(err) {
		// Rien à démasquer : le DELETE est idempotent, pas d'erreur à remonter.
		return nil
	}
	return err
}

func (s *PgStore) ListBlockedAuthors(ctx context.Context, userID string) ([]BlockedAuthor, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT blocked_owner_id, created_at FROM author_blocks
		WHERE user_id = $1 ORDER BY created_at DESC`,
		userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []BlockedAuthor{}
	for rows.Next() {
		var b BlockedAuthor
		if err := rows.Scan(&b.OwnerID, &b.BlockedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}
