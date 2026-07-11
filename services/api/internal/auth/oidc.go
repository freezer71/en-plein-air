package auth

import (
	"context"
	"errors"
	"fmt"
	"sync"

	"github.com/coreos/go-oidc/v3/oidc"
)

var ErrOAuthNotConfigured = errors.New("connexion oauth non configurée")

var oidcIssuers = map[string]string{
	"apple":  "https://appleid.apple.com",
	"google": "https://accounts.google.com",
}

// OIDCVerifier vérifie les identity tokens Apple/Google contre les JWKS
// publics des fournisseurs (découverte OIDC). Les vérificateurs sont créés
// paresseusement : aucun appel réseau au démarrage de l'API.
type OIDCVerifier struct {
	// clientIDs contient l'audience attendue par fournisseur ; un fournisseur
	// absent est considéré non configuré.
	clientIDs map[string]string

	mu        sync.Mutex
	verifiers map[string]*oidc.IDTokenVerifier
}

func NewOIDCVerifier(appleClientID, googleClientID string) *OIDCVerifier {
	ids := map[string]string{}
	if appleClientID != "" {
		ids["apple"] = appleClientID
	}
	if googleClientID != "" {
		ids["google"] = googleClientID
	}
	return &OIDCVerifier{clientIDs: ids, verifiers: map[string]*oidc.IDTokenVerifier{}}
}

func (v *OIDCVerifier) Verify(ctx context.Context, provider, identityToken string) (Identity, error) {
	verifier, err := v.verifierFor(ctx, provider)
	if err != nil {
		return Identity{}, err
	}
	token, err := verifier.Verify(ctx, identityToken)
	if err != nil {
		return Identity{}, fmt.Errorf("%w : %v", ErrInvalidToken, err)
	}
	var claims struct {
		Email string `json:"email"`
	}
	if err := token.Claims(&claims); err != nil {
		return Identity{}, fmt.Errorf("%w : claims illisibles", ErrInvalidToken)
	}
	return Identity{Subject: token.Subject, Email: claims.Email}, nil
}

func (v *OIDCVerifier) verifierFor(ctx context.Context, provider string) (*oidc.IDTokenVerifier, error) {
	clientID, ok := v.clientIDs[provider]
	if !ok {
		return nil, ErrOAuthNotConfigured
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if cached, ok := v.verifiers[provider]; ok {
		return cached, nil
	}
	p, err := oidc.NewProvider(ctx, oidcIssuers[provider])
	if err != nil {
		return nil, fmt.Errorf("découverte OIDC %s : %w", provider, err)
	}
	verifier := p.Verifier(&oidc.Config{ClientID: clientID})
	v.verifiers[provider] = verifier
	return verifier, nil
}
