package auth

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound           = errors.New("introuvable")
	ErrEmailTaken         = errors.New("email déjà utilisé")
	ErrInvalidCredentials = errors.New("identifiants invalides")
	ErrInvalidEmail       = errors.New("email invalide")
	ErrWeakPassword       = errors.New("mot de passe trop court (12 caractères minimum)")
	ErrTokenReused        = errors.New("refresh token réutilisé : session révoquée")
)

type User struct {
	ID          string
	Email       string
	DisplayName string
	// Role vaut "user" ou "admin". La promotion se fait en base
	// (pas d'endpoint d'auto-promotion).
	Role string
}

// RefreshTokenRecord est l'état persistant d'un refresh token (jamais le
// token en clair : uniquement son empreinte, gérée par le Store).
type RefreshTokenRecord struct {
	ID         string
	UserID     string
	ExpiresAt  time.Time
	RevokedAt  *time.Time
	ReplacedBy *string
}

// Identity est le résultat de la vérification d'un identity token OAuth.
type Identity struct {
	Subject string
	Email   string
}

// IdentityVerifier vérifie un identity token Apple ou Google.
// L'implémentation réelle interroge les JWKS des fournisseurs ; les tests
// injectent un fake.
type IdentityVerifier interface {
	Verify(ctx context.Context, provider, identityToken string) (Identity, error)
}

// Store est la persistance de l'authentification. Contrats attendus :
//   - CreateUserWithPassword est atomique (user + credentials) et retourne
//     ErrEmailTaken en cas de doublon ;
//   - RotateRefreshToken est atomique : révoque l'ancien token (revoked_at,
//     replaced_by) et insère le nouveau ;
//   - les lectures retournent ErrNotFound si rien ne correspond.
type Store interface {
	CreateUserWithPassword(ctx context.Context, email, passwordHash, displayName string) (User, error)
	UserWithCredentialsByEmail(ctx context.Context, email string) (User, string, error)
	UserByID(ctx context.Context, id string) (User, error)
	FindOrCreateOAuthUser(ctx context.Context, provider, subject, email string) (User, error)
	InsertRefreshToken(ctx context.Context, userID string, tokenHash []byte, deviceName string, expiresAt time.Time) (string, error)
	RefreshTokenByHash(ctx context.Context, tokenHash []byte) (RefreshTokenRecord, error)
	RotateRefreshToken(ctx context.Context, oldID, userID string, newHash []byte, expiresAt time.Time) (string, error)
	RevokeAllRefreshTokens(ctx context.Context, userID string) error
}
