package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const pgUniqueViolation = "23505"

// PgStore implémente Store sur Postgres (pgx).
type PgStore struct {
	pool *pgxpool.Pool
}

func NewPgStore(pool *pgxpool.Pool) *PgStore { return &PgStore{pool: pool} }

func (s *PgStore) CreateUserWithPassword(ctx context.Context, email, passwordHash, displayName string) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var u User
	err = tx.QueryRow(ctx,
		`INSERT INTO users (email, display_name) VALUES ($1, $2)
		 RETURNING id, email, display_name, role`,
		email, displayName,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role)
	if isUniqueViolation(err) {
		return User{}, ErrEmailTaken
	}
	if err != nil {
		return User{}, fmt.Errorf("insertion user : %w", err)
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO credentials (user_id, password_hash) VALUES ($1, $2)`,
		u.ID, passwordHash,
	); err != nil {
		return User{}, fmt.Errorf("insertion credentials : %w", err)
	}
	return u, tx.Commit(ctx)
}

func (s *PgStore) UserWithCredentialsByEmail(ctx context.Context, email string) (User, string, error) {
	var u User
	var hash string
	err := s.pool.QueryRow(ctx,
		`SELECT u.id, u.email, u.display_name, u.role, c.password_hash
		 FROM users u JOIN credentials c ON c.user_id = u.id
		 WHERE u.email = $1 AND u.deleted_at IS NULL`,
		email,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, "", ErrNotFound
	}
	if err != nil {
		return User{}, "", err
	}
	return u, hash, nil
}

func (s *PgStore) UserByID(ctx context.Context, id string) (User, error) {
	var u User
	err := s.pool.QueryRow(ctx,
		`SELECT id, email, display_name, role FROM users
		 WHERE id = $1 AND deleted_at IS NULL`,
		id,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

// FindOrCreateOAuthUser retrouve le compte lié à (provider, subject), sinon
// le crée. Si l'email est déjà pris par un compte existant, l'identité OAuth
// y est liée : les emails Apple/Google sont vérifiés par le fournisseur.
func (s *PgStore) FindOrCreateOAuthUser(ctx context.Context, provider, subject, email string) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var u User
	err = tx.QueryRow(ctx,
		`SELECT u.id, u.email, u.display_name, u.role
		 FROM oauth_identities oi JOIN users u ON u.id = oi.user_id
		 WHERE oi.provider = $1 AND oi.subject = $2 AND u.deleted_at IS NULL`,
		provider, subject,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role)
	switch {
	case err == nil:
		return u, tx.Commit(ctx)
	case !errors.Is(err, pgx.ErrNoRows):
		return User{}, err
	}

	// Pas d'identité connue : compte existant par email, sinon création.
	err = tx.QueryRow(ctx,
		`SELECT id, email, display_name, role FROM users
		 WHERE email = $1 AND deleted_at IS NULL`,
		email,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx,
			`INSERT INTO users (email) VALUES ($1) RETURNING id, email, display_name, role`,
			email,
		).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role)
	}
	if err != nil {
		return User{}, fmt.Errorf("résolution du compte oauth : %w", err)
	}

	if _, err := tx.Exec(ctx,
		`INSERT INTO oauth_identities (user_id, provider, subject) VALUES ($1, $2, $3)`,
		u.ID, provider, subject,
	); err != nil {
		return User{}, fmt.Errorf("liaison identité oauth : %w", err)
	}
	return u, tx.Commit(ctx)
}

func (s *PgStore) InsertRefreshToken(ctx context.Context, userID string, tokenHash []byte, deviceName string, expiresAt time.Time) (string, error) {
	var id string
	err := s.pool.QueryRow(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, device_name, expires_at)
		 VALUES ($1, $2, $3, $4) RETURNING id`,
		userID, tokenHash, deviceName, expiresAt,
	).Scan(&id)
	return id, err
}

func (s *PgStore) RefreshTokenByHash(ctx context.Context, tokenHash []byte) (RefreshTokenRecord, error) {
	var rec RefreshTokenRecord
	err := s.pool.QueryRow(ctx,
		`SELECT id, user_id, expires_at, revoked_at, replaced_by
		 FROM refresh_tokens WHERE token_hash = $1`,
		tokenHash,
	).Scan(&rec.ID, &rec.UserID, &rec.ExpiresAt, &rec.RevokedAt, &rec.ReplacedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return RefreshTokenRecord{}, ErrNotFound
	}
	return rec, err
}

func (s *PgStore) RotateRefreshToken(ctx context.Context, oldID, userID string, newHash []byte, expiresAt time.Time) (string, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var newID string
	if err := tx.QueryRow(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
		 VALUES ($1, $2, $3) RETURNING id`,
		userID, newHash, expiresAt,
	).Scan(&newID); err != nil {
		return "", fmt.Errorf("insertion du nouveau token : %w", err)
	}
	if _, err := tx.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2
		 WHERE id = $1 AND revoked_at IS NULL`,
		oldID, newID,
	); err != nil {
		return "", fmt.Errorf("révocation de l'ancien token : %w", err)
	}
	return newID, tx.Commit(ctx)
}

func (s *PgStore) RevokeAllRefreshTokens(ctx context.Context, userID string) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = now()
		 WHERE user_id = $1 AND revoked_at IS NULL`,
		userID,
	)
	return err
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation
}
