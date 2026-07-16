package auth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/mail"
	"strings"
	"time"
)

const (
	minPasswordLength = 12
	// maxPasswordLength borne le coût du hachage argon2id : un mot de passe
	// démesuré est un vecteur de déni de service (temps CPU/mémoire).
	maxPasswordLength = 512
)

// dummyPasswordHash sert à égaliser le temps de réponse du login lorsque
// l'email est inconnu : on exécute une vérification argon2id factice pour ne
// pas révéler l'existence d'un compte par le timing. Calculé une fois au
// démarrage avec les paramètres argon2 par défaut.
var dummyPasswordHash = mustDummyHash()

func mustDummyHash() string {
	h, err := HashPassword("mot de passe factice pour égaliser le timing")
	if err != nil {
		panic(fmt.Sprintf("auth : impossible de pré-calculer le hash factice : %v", err))
	}
	return h
}

// normalizeEmail parse et normalise un email (trim + minuscule) via
// mail.ParseAddress ; l'adresse retenue est la partie <adresse> de l'entrée.
func normalizeEmail(raw string) (string, error) {
	addr, err := mail.ParseAddress(strings.TrimSpace(raw))
	if err != nil {
		return "", ErrInvalidEmail
	}
	return strings.ToLower(addr.Address), nil
}

// TokenPair est la réponse d'authentification exposée par l'API.
type TokenPair struct {
	AccessToken  string
	RefreshToken string
	// ExpiresIn est la durée de vie de l'access token, en secondes.
	ExpiresIn int
}

// Service porte les règles d'authentification : inscription, connexion,
// rotation des refresh tokens avec détection de réutilisation, OAuth.
type Service struct {
	store      Store
	issuer     *TokenIssuer
	verifier   IdentityVerifier
	refreshTTL time.Duration
	now        func() time.Time
}

func NewService(store Store, issuer *TokenIssuer, verifier IdentityVerifier, refreshTTL time.Duration) *Service {
	return &Service{
		store:      store,
		issuer:     issuer,
		verifier:   verifier,
		refreshTTL: refreshTTL,
		now:        time.Now,
	}
}

func (s *Service) Issuer() *TokenIssuer { return s.issuer }

func (s *Service) User(ctx context.Context, id string) (User, error) {
	return s.store.UserByID(ctx, id)
}

func (s *Service) Register(ctx context.Context, email, password, displayName string) (TokenPair, error) {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return TokenPair{}, ErrInvalidEmail
	}
	if len(password) < minPasswordLength || len(password) > maxPasswordLength {
		return TokenPair{}, ErrWeakPassword
	}
	hash, err := HashPassword(password)
	if err != nil {
		return TokenPair{}, fmt.Errorf("hachage : %w", err)
	}
	user, err := s.store.CreateUserWithPassword(ctx, normEmail, hash, displayName)
	if err != nil {
		return TokenPair{}, err
	}
	return s.issuePair(ctx, user.ID)
}

func (s *Service) Login(ctx context.Context, email, password string) (TokenPair, error) {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		// Email malformé : même réponse qu'un mauvais mot de passe, et on exécute
		// tout de même une vérification factice pour égaliser le timing.
		_, _ = VerifyPassword(password, dummyPasswordHash)
		return TokenPair{}, ErrInvalidCredentials
	}
	user, hash, err := s.store.UserWithCredentialsByEmail(ctx, normEmail)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			// Email inconnu : oracle temporel évité par une vérification factice
			// avant de renvoyer la même erreur qu'un mauvais mot de passe.
			_, _ = VerifyPassword(password, dummyPasswordHash)
			return TokenPair{}, ErrInvalidCredentials
		}
		// Panne d'infrastructure : on remonte l'erreur telle quelle (⇒ 500),
		// jamais une déconnexion trompeuse.
		return TokenPair{}, err
	}
	ok, err := VerifyPassword(password, hash)
	if err != nil || !ok {
		return TokenPair{}, ErrInvalidCredentials
	}
	s.purgeExpiredTokens(ctx)
	return s.issuePair(ctx, user.ID)
}

// Refresh échange un refresh token valide contre une nouvelle paire.
// L'ancien token est révoqué (rotation). Si le token présenté a déjà été
// tourné ou révoqué, c'est un signe de vol : toute la session de
// l'utilisateur est révoquée.
func (s *Service) Refresh(ctx context.Context, refreshToken string) (TokenPair, error) {
	rec, err := s.store.RefreshTokenByHash(ctx, HashRefreshToken(refreshToken))
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return TokenPair{}, fmt.Errorf("%w : token inconnu", ErrInvalidToken)
		}
		// Panne d'infrastructure : on remonte l'erreur (⇒ 500), pas une
		// déconnexion trompeuse.
		return TokenPair{}, err
	}
	if rec.ReplacedBy != nil {
		// Token déjà tourné : celui qui le présente n'est pas celui qui a fait
		// la rotation — vol probable, on révoque toute la session.
		_ = s.store.RevokeAllRefreshTokens(ctx, rec.UserID)
		return TokenPair{}, ErrTokenReused
	}
	if rec.RevokedAt != nil {
		return TokenPair{}, fmt.Errorf("%w : token révoqué", ErrInvalidToken)
	}
	if s.now().After(rec.ExpiresAt) {
		return TokenPair{}, fmt.Errorf("%w : token expiré", ErrInvalidToken)
	}

	newToken, err := NewRefreshToken()
	if err != nil {
		return TokenPair{}, err
	}
	if _, err := s.store.RotateRefreshToken(ctx, rec.ID, rec.UserID, HashRefreshToken(newToken), s.now().Add(s.refreshTTL)); err != nil {
		if errors.Is(err, ErrTokenReused) {
			// Rotation concurrente détectée par le store (ancien token déjà
			// révoqué) : on traite comme un vol et on révoque toute la session.
			_ = s.store.RevokeAllRefreshTokens(ctx, rec.UserID)
			return TokenPair{}, ErrTokenReused
		}
		return TokenPair{}, fmt.Errorf("rotation : %w", err)
	}
	access, err := s.issuer.IssueAccessToken(rec.UserID)
	if err != nil {
		return TokenPair{}, err
	}
	s.purgeExpiredTokens(ctx)
	return TokenPair{
		AccessToken:  access,
		RefreshToken: newToken,
		ExpiresIn:    int(s.issuer.AccessTTL() / time.Second),
	}, nil
}

// OAuthLogin vérifie un identity token Apple/Google et connecte (ou crée)
// le compte lié à ce sujet.
func (s *Service) OAuthLogin(ctx context.Context, provider, identityToken string) (TokenPair, error) {
	identity, err := s.verifier.Verify(ctx, provider, identityToken)
	if errors.Is(err, ErrOAuthNotConfigured) {
		return TokenPair{}, err
	}
	if err != nil {
		return TokenPair{}, fmt.Errorf("%w : %v", ErrInvalidToken, err)
	}
	// Email normalisé de façon cohérente avec register/login. Un email présent
	// mais invalide est refusé ; un email absent (ex. Apple masqué sans relais)
	// laisse le store trancher (ErrOAuthEmailRequired si aucune identité liée).
	email := ""
	if strings.TrimSpace(identity.Email) != "" {
		norm, nerr := normalizeEmail(identity.Email)
		if nerr != nil {
			return TokenPair{}, ErrOAuthEmailRequired
		}
		email = norm
	}
	user, err := s.store.FindOrCreateOAuthUser(ctx, provider, identity.Subject, email, identity.EmailVerified)
	if err != nil {
		return TokenPair{}, err
	}
	return s.issuePair(ctx, user.ID)
}

// Logout révoque le refresh token présenté (déconnexion). Idempotent : un token
// vide ou déjà révoqué n'est pas une erreur.
func (s *Service) Logout(ctx context.Context, refreshToken string) error {
	if refreshToken == "" {
		return nil
	}
	return s.store.RevokeRefreshToken(ctx, HashRefreshToken(refreshToken))
}

// purgeExpiredTokens supprime les refresh tokens expirés de façon best-effort :
// une erreur de purge ne doit jamais faire échouer l'authentification.
func (s *Service) purgeExpiredTokens(ctx context.Context) {
	if err := s.store.PurgeExpiredRefreshTokens(ctx); err != nil {
		slog.Warn("purge des refresh tokens expirés échouée", "erreur", err)
	}
}

func (s *Service) issuePair(ctx context.Context, userID string) (TokenPair, error) {
	access, err := s.issuer.IssueAccessToken(userID)
	if err != nil {
		return TokenPair{}, err
	}
	refresh, err := NewRefreshToken()
	if err != nil {
		return TokenPair{}, err
	}
	if _, err := s.store.InsertRefreshToken(ctx, userID, HashRefreshToken(refresh), "", s.now().Add(s.refreshTTL)); err != nil {
		return TokenPair{}, fmt.Errorf("persistance du refresh token : %w", err)
	}
	return TokenPair{
		AccessToken:  access,
		RefreshToken: refresh,
		ExpiresIn:    int(s.issuer.AccessTTL() / time.Second),
	}, nil
}
