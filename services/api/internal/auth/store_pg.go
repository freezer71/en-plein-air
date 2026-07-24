package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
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

// CreateUserWithPassword crée le compte et ses identifiants en une transaction.
// consentVersion non vide y ajoute la preuve d'acceptation des CGU : elle doit
// être atomique avec la création du compte, sinon on garderait des comptes sans
// trace du consentement en cas d'échec partiel.
func (s *PgStore) CreateUserWithPassword(ctx context.Context, email, passwordHash, displayName, consentVersion string) (User, error) {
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
	if consentVersion != "" {
		if _, err := tx.Exec(ctx,
			`INSERT INTO consents (user_id, kind, version) VALUES ($1, $2, $3)`,
			u.ID, ConsentTerms, consentVersion,
		); err != nil {
			return User{}, fmt.Errorf("insertion consentement : %w", err)
		}
	}
	return u, tx.Commit(ctx)
}

func (s *PgStore) UserWithCredentialsByEmail(ctx context.Context, email string) (User, string, error) {
	var u User
	var hash string
	err := s.pool.QueryRow(ctx,
		`SELECT u.id, u.email, u.display_name, u.role, u.email_verified, c.password_hash
		 FROM users u JOIN credentials c ON c.user_id = u.id
		 WHERE u.email = $1 AND u.deleted_at IS NULL`,
		email,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role, &u.EmailVerified, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, "", ErrNotFound
	}
	if err != nil {
		return User{}, "", err
	}
	u.HasPassword = true
	return u, hash, nil
}

func (s *PgStore) UserByID(ctx context.Context, id string) (User, error) {
	return s.scanUser(ctx, `WHERE u.id = $1 AND u.deleted_at IS NULL`, id)
}

func (s *PgStore) UserByEmail(ctx context.Context, email string) (User, error) {
	return s.scanUser(ctx, `WHERE u.email = $1 AND u.deleted_at IS NULL`, email)
}

// scanUser lit un utilisateur enrichi (email_verified + has_password via le
// LEFT JOIN sur credentials) selon la clause WHERE et l'argument donnés.
func (s *PgStore) scanUser(ctx context.Context, where string, arg any) (User, error) {
	var u User
	err := s.pool.QueryRow(ctx,
		`SELECT u.id, u.email, u.display_name, u.role, u.email_verified,
		        (c.user_id IS NOT NULL) AS has_password
		 FROM users u LEFT JOIN credentials c ON c.user_id = u.id `+where,
		arg,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role, &u.EmailVerified, &u.HasPassword)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

// FindOrCreateOAuthUser retrouve le compte lié à (provider, subject), sinon
// le crée. La résolution par égalité d'email (compte existant ou création)
// n'est autorisée que si l'email est présent ET vérifié par le fournisseur :
// sans quoi un tiers pourrait usurper un compte en présentant un email qu'il
// ne contrôle pas.
func (s *PgStore) FindOrCreateOAuthUser(ctx context.Context, provider, subject, email string, emailVerified bool) (User, error) {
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
		// Identité déjà liée : reconnexion légitime, aucune résolution par
		// email nécessaire.
		return u, tx.Commit(ctx)
	case !errors.Is(err, pgx.ErrNoRows):
		return User{}, err
	}

	// Aucune identité connue : toute liaison passe désormais par l'email, qui
	// doit être présent et vérifié.
	email = strings.TrimSpace(email)
	if email == "" {
		return User{}, ErrOAuthEmailRequired
	}
	if !emailVerified {
		return User{}, ErrOAuthEmailNotVerified
	}

	// Pas d'identité connue : compte existant par email, sinon création.
	err = tx.QueryRow(ctx,
		`SELECT id, email, display_name, role FROM users
		 WHERE email = $1 AND deleted_at IS NULL`,
		email,
	).Scan(&u.ID, &u.Email, &u.DisplayName, &u.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		// Compte créé via OAuth : l'email est déjà vérifié par le fournisseur.
		err = tx.QueryRow(ctx,
			`INSERT INTO users (email, email_verified) VALUES ($1, true)
			 RETURNING id, email, display_name, role`,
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
	// Le join sur users + deleted_at IS NULL empêche un compte soft-supprimé de
	// rafraîchir : ses tokens deviennent inutilisables (traités comme inconnus).
	err := s.pool.QueryRow(ctx,
		`SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at, rt.replaced_by
		 FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
		 WHERE rt.token_hash = $1 AND u.deleted_at IS NULL`,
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
	tag, err := tx.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2
		 WHERE id = $1 AND revoked_at IS NULL`,
		oldID, newID,
	)
	if err != nil {
		return "", fmt.Errorf("révocation de l'ancien token : %w", err)
	}
	if tag.RowsAffected() == 0 {
		// L'ancien token était déjà révoqué : une rotation concurrente l'a
		// devancé (ou c'est une réutilisation). On n'insère pas de nouveau
		// token — le rollback annule l'INSERT ci-dessus.
		return "", ErrTokenReused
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

// RevokeRefreshToken révoque le token correspondant à l'empreinte donnée
// (déconnexion). Idempotent : 0 ligne affectée (token inconnu ou déjà révoqué)
// n'est pas une erreur.
func (s *PgStore) RevokeRefreshToken(ctx context.Context, tokenHash []byte) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = now()
		 WHERE token_hash = $1 AND revoked_at IS NULL`,
		tokenHash,
	)
	return err
}

// PurgeExpiredRefreshTokens supprime les tokens expirés : une fois expirés ils
// ne sont plus rafraîchissables, et leur conservation n'apporte plus rien à la
// détection de réutilisation. Appelée de façon opportuniste (best-effort).
func (s *PgStore) PurgeExpiredRefreshTokens(ctx context.Context) error {
	_, err := s.pool.Exec(ctx,
		`DELETE FROM refresh_tokens WHERE expires_at < now()`,
	)
	return err
}

// --- Gestion du compte ---

func (s *PgStore) UpdateDisplayName(ctx context.Context, userID, displayName string) (User, error) {
	tag, err := s.pool.Exec(ctx,
		`UPDATE users SET display_name = $2 WHERE id = $1 AND deleted_at IS NULL`,
		userID, displayName,
	)
	if err != nil {
		return User{}, err
	}
	if tag.RowsAffected() == 0 {
		return User{}, ErrNotFound
	}
	return s.UserByID(ctx, userID)
}

func (s *PgStore) CredentialsByUserID(ctx context.Context, userID string) (string, error) {
	var hash string
	err := s.pool.QueryRow(ctx,
		`SELECT password_hash FROM credentials WHERE user_id = $1`,
		userID,
	).Scan(&hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return hash, err
}

func (s *PgStore) UpdatePassword(ctx context.Context, userID, passwordHash string) error {
	tag, err := s.pool.Exec(ctx,
		`UPDATE credentials SET password_hash = $2, updated_at = now() WHERE user_id = $1`,
		userID, passwordHash,
	)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteUser efface le compte (droit à l'effacement RGPD). Le ON DELETE CASCADE
// de toutes les tables liées à users purge credentials, refresh tokens, traces,
// sorties, favoris, codes de vérification…
func (s *PgStore) DeleteUser(ctx context.Context, userID string) error {
	tag, err := s.pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// --- Vérification d'email ---

func (s *PgStore) SetEmailVerified(ctx context.Context, userID string) error {
	_, err := s.pool.Exec(ctx,
		`UPDATE users SET email_verified = true WHERE id = $1`, userID,
	)
	return err
}

// InsertVerificationCode invalide les codes actifs existants du user (un seul
// code valide à la fois) puis insère le nouveau, de façon atomique.
func (s *PgStore) InsertVerificationCode(ctx context.Context, userID string, codeHash []byte, expiresAt time.Time) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx,
		`DELETE FROM email_verification_codes WHERE user_id = $1`, userID,
	); err != nil {
		return fmt.Errorf("purge des anciens codes : %w", err)
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO email_verification_codes (user_id, code_hash, expires_at)
		 VALUES ($1, $2, $3)`,
		userID, codeHash, expiresAt,
	); err != nil {
		return fmt.Errorf("insertion du code : %w", err)
	}
	return tx.Commit(ctx)
}

func (s *PgStore) LatestVerificationCode(ctx context.Context, userID string) (VerificationCodeRecord, error) {
	var rec VerificationCodeRecord
	err := s.pool.QueryRow(ctx,
		`SELECT id, user_id, code_hash, attempts, expires_at, consumed_at
		 FROM email_verification_codes
		 WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
		userID,
	).Scan(&rec.ID, &rec.UserID, &rec.CodeHash, &rec.Attempts, &rec.ExpiresAt, &rec.ConsumedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return VerificationCodeRecord{}, ErrNotFound
	}
	return rec, err
}

// ConsumeVerificationCode marque le code consommé de façon atomique : 0 ligne
// affectée signifie qu'il l'était déjà (course), traité comme code invalide.
func (s *PgStore) ConsumeVerificationCode(ctx context.Context, id string) error {
	tag, err := s.pool.Exec(ctx,
		`UPDATE email_verification_codes SET consumed_at = now()
		 WHERE id = $1 AND consumed_at IS NULL`,
		id,
	)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrInvalidCode
	}
	return nil
}

func (s *PgStore) IncrementVerificationAttempts(ctx context.Context, id string) (int, error) {
	var attempts int
	err := s.pool.QueryRow(ctx,
		`UPDATE email_verification_codes SET attempts = attempts + 1
		 WHERE id = $1 RETURNING attempts`,
		id,
	).Scan(&attempts)
	return attempts, err
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation
}
