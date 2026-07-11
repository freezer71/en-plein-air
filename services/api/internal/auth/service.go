package auth

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"time"
)

const minPasswordLength = 12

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
	if _, err := mail.ParseAddress(email); err != nil {
		return TokenPair{}, ErrInvalidEmail
	}
	if len(password) < minPasswordLength {
		return TokenPair{}, ErrWeakPassword
	}
	hash, err := HashPassword(password)
	if err != nil {
		return TokenPair{}, fmt.Errorf("hachage : %w", err)
	}
	user, err := s.store.CreateUserWithPassword(ctx, email, hash, displayName)
	if err != nil {
		return TokenPair{}, err
	}
	return s.issuePair(ctx, user.ID)
}

func (s *Service) Login(ctx context.Context, email, password string) (TokenPair, error) {
	user, hash, err := s.store.UserWithCredentialsByEmail(ctx, email)
	if err != nil {
		// Même erreur qu'un mauvais mot de passe : pas d'énumération de comptes.
		return TokenPair{}, ErrInvalidCredentials
	}
	ok, err := VerifyPassword(password, hash)
	if err != nil || !ok {
		return TokenPair{}, ErrInvalidCredentials
	}
	return s.issuePair(ctx, user.ID)
}

// Refresh échange un refresh token valide contre une nouvelle paire.
// L'ancien token est révoqué (rotation). Si le token présenté a déjà été
// tourné ou révoqué, c'est un signe de vol : toute la session de
// l'utilisateur est révoquée.
func (s *Service) Refresh(ctx context.Context, refreshToken string) (TokenPair, error) {
	rec, err := s.store.RefreshTokenByHash(ctx, HashRefreshToken(refreshToken))
	if err != nil {
		return TokenPair{}, fmt.Errorf("%w : token inconnu", ErrInvalidToken)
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
		return TokenPair{}, fmt.Errorf("rotation : %w", err)
	}
	access, err := s.issuer.IssueAccessToken(rec.UserID)
	if err != nil {
		return TokenPair{}, err
	}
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
	user, err := s.store.FindOrCreateOAuthUser(ctx, provider, identity.Subject, identity.Email)
	if err != nil {
		return TokenPair{}, err
	}
	return s.issuePair(ctx, user.ID)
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
