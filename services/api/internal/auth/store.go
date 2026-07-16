package auth

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound              = errors.New("introuvable")
	ErrEmailTaken            = errors.New("email déjà utilisé")
	ErrInvalidCredentials    = errors.New("identifiants invalides")
	ErrInvalidEmail          = errors.New("email invalide")
	ErrWeakPassword          = errors.New("mot de passe trop court (12 caractères minimum)")
	ErrTokenReused           = errors.New("refresh token réutilisé : session révoquée")
	ErrOAuthEmailRequired    = errors.New("email oauth requis")
	ErrOAuthEmailNotVerified = errors.New("email oauth non vérifié")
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
	// EmailVerified reflète le claim email_verified du fournisseur : seul un
	// email vérifié autorise la résolution d'un compte par égalité d'email
	// (sinon usurpation possible). Absence du claim ⇒ non vérifié.
	EmailVerified bool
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
//     replaced_by) et insère le nouveau ; si l'ancien était déjà révoqué
//     (rotation concurrente), il retourne ErrTokenReused sans délivrer de token ;
//   - les lectures retournent ErrNotFound si rien ne correspond.
type Store interface {
	CreateUserWithPassword(ctx context.Context, email, passwordHash, displayName string) (User, error)
	UserWithCredentialsByEmail(ctx context.Context, email string) (User, string, error)
	UserByID(ctx context.Context, id string) (User, error)
	FindOrCreateOAuthUser(ctx context.Context, provider, subject, email string, emailVerified bool) (User, error)
	InsertRefreshToken(ctx context.Context, userID string, tokenHash []byte, deviceName string, expiresAt time.Time) (string, error)
	RefreshTokenByHash(ctx context.Context, tokenHash []byte) (RefreshTokenRecord, error)
	RotateRefreshToken(ctx context.Context, oldID, userID string, newHash []byte, expiresAt time.Time) (string, error)
	RevokeAllRefreshTokens(ctx context.Context, userID string) error
	// RevokeRefreshToken révoque le token correspondant à l'empreinte donnée.
	// Idempotent : un token inconnu ou déjà révoqué ne produit pas d'erreur.
	RevokeRefreshToken(ctx context.Context, tokenHash []byte) error
	// PurgeExpiredRefreshTokens supprime les refresh tokens expirés au-delà de
	// la fenêtre utile. Appelé de façon best-effort (erreur non bloquante).
	PurgeExpiredRefreshTokens(ctx context.Context) error
}
