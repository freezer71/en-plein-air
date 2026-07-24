package auth

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"testing"
	"time"

	mailer "enpleinair/api/internal/email"
)

// recordingSender capture les emails envoyés pour que les tests lisent le code
// de vérification (le code en clair n'existe que dans l'email envoyé).
type recordingSender struct{ messages []mailer.Message }

func (r *recordingSender) Send(_ context.Context, msg mailer.Message) error {
	r.messages = append(r.messages, msg)
	return nil
}

var sixDigits = regexp.MustCompile(`\d{6}`)

func (r *recordingSender) lastCode(t *testing.T) string {
	t.Helper()
	if len(r.messages) == 0 {
		t.Fatal("aucun email de vérification envoyé")
	}
	last := r.messages[len(r.messages)-1]
	code := sixDigits.FindString(last.Text)
	if code == "" {
		t.Fatalf("aucun code à 6 chiffres dans l'email : %q", last.Text)
	}
	return code
}

func newTestService() (*Service, *fakeStore, *recordingSender) {
	store := newFakeStore()
	issuer := NewTokenIssuer([]byte("test-secret"), 15*time.Minute, nil)
	sender := &recordingSender{}
	svc := NewService(store, issuer, fakeVerifier{}, sender, 60*24*time.Hour)
	return svc, store, sender
}

// registerVerified inscrit un utilisateur puis valide son email via le code
// capturé, et retourne la paire de tokens délivrée à la vérification.
func registerVerified(t *testing.T, svc *Service, sender *recordingSender, email, password, displayName string) TokenPair {
	t.Helper()
	if err := svc.Register(context.Background(), email, password, displayName, true); err != nil {
		t.Fatalf("Register : %v", err)
	}
	pair, err := svc.VerifyEmail(context.Background(), email, sender.lastCode(t))
	if err != nil {
		t.Fatalf("VerifyEmail : %v", err)
	}
	return pair
}

const validPassword = "un mot de passe solide"

func TestRegisterThenVerifyReturnsWorkingTokenPair(t *testing.T) {
	svc, _, sender := newTestService()
	ctx := context.Background()

	pair := registerVerified(t, svc, sender, "marie@example.org", validPassword, "Marie")
	if pair.ExpiresIn != int(15*time.Minute/time.Second) {
		t.Fatalf("ExpiresIn = %d, attendu 900", pair.ExpiresIn)
	}
	// L'access token doit être vérifiable et porter l'utilisateur créé.
	userID, err := svc.Issuer().ParseAccessToken(pair.AccessToken)
	if err != nil {
		t.Fatalf("access token invalide : %v", err)
	}
	user, err := svc.User(ctx, userID)
	if err != nil {
		t.Fatalf("User : %v", err)
	}
	if user.Email != "marie@example.org" || user.DisplayName != "Marie" {
		t.Fatalf("utilisateur inattendu : %+v", user)
	}
	// Le refresh token doit fonctionner.
	if _, err := svc.Refresh(ctx, pair.RefreshToken); err != nil {
		t.Fatalf("le refresh token émis à l'inscription doit être utilisable : %v", err)
	}
}

func TestRegisterRejectsDuplicateEmail(t *testing.T) {
	svc, _, _ := newTestService()
	ctx := context.Background()
	if err := svc.Register(ctx, "marie@example.org", validPassword, "", true); err != nil {
		t.Fatalf("premier Register : %v", err)
	}
	err := svc.Register(ctx, "marie@example.org", validPassword, "", true)
	if !errors.Is(err, ErrEmailTaken) {
		t.Fatalf("err = %v, attendu ErrEmailTaken", err)
	}
}

func TestRegisterValidatesInput(t *testing.T) {
	svc, _, _ := newTestService()
	ctx := context.Background()
	if err := svc.Register(ctx, "pas-un-email", validPassword, "", true); !errors.Is(err, ErrInvalidEmail) {
		t.Fatalf("email invalide : err = %v, attendu ErrInvalidEmail", err)
	}
	if err := svc.Register(ctx, "ok@example.org", "court", "", true); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("mot de passe court : err = %v, attendu ErrWeakPassword", err)
	}
}

func TestLoginSucceedsWithCorrectPassword(t *testing.T) {
	svc, _, sender := newTestService()
	ctx := context.Background()
	registerVerified(t, svc, sender, "marie@example.org", validPassword, "")
	pair, err := svc.Login(ctx, "marie@example.org", validPassword)
	if err != nil {
		t.Fatalf("Login : %v", err)
	}
	if _, err := svc.Issuer().ParseAccessToken(pair.AccessToken); err != nil {
		t.Fatalf("access token invalide : %v", err)
	}
}

func TestLoginRejectsBadCredentialsUniformly(t *testing.T) {
	svc, _, sender := newTestService()
	ctx := context.Background()
	registerVerified(t, svc, sender, "marie@example.org", validPassword, "")
	// Mauvais mot de passe et email inconnu doivent retourner LA MÊME erreur
	// (pas d'énumération de comptes).
	_, errWrongPass := svc.Login(ctx, "marie@example.org", "mauvais mot de passe !")
	if !errors.Is(errWrongPass, ErrInvalidCredentials) {
		t.Fatalf("mauvais mdp : err = %v, attendu ErrInvalidCredentials", errWrongPass)
	}
	_, errUnknown := svc.Login(ctx, "inconnue@example.org", validPassword)
	if !errors.Is(errUnknown, ErrInvalidCredentials) {
		t.Fatalf("email inconnu : err = %v, attendu ErrInvalidCredentials", errUnknown)
	}
}

func TestRefreshRotatesToken(t *testing.T) {
	svc, _, sender := newTestService()
	ctx := context.Background()
	pair := registerVerified(t, svc, sender, "marie@example.org", validPassword, "")

	pair2, err := svc.Refresh(ctx, pair.RefreshToken)
	if err != nil {
		t.Fatalf("Refresh : %v", err)
	}
	if pair2.RefreshToken == pair.RefreshToken {
		t.Fatal("le refresh token doit être remplacé à chaque usage (rotation)")
	}
	// Le nouveau token fonctionne.
	if _, err := svc.Refresh(ctx, pair2.RefreshToken); err != nil {
		t.Fatalf("le nouveau refresh token doit être utilisable : %v", err)
	}
}

func TestRefreshRejectsUnknownToken(t *testing.T) {
	svc, _, _ := newTestService()
	_, err := svc.Refresh(context.Background(), "token-jamais-emis")
	if !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("err = %v, attendu ErrInvalidToken", err)
	}
}

func TestRefreshRejectsExpiredToken(t *testing.T) {
	store := newFakeStore()
	issuer := NewTokenIssuer([]byte("s"), 15*time.Minute, nil)
	// TTL de refresh négatif : tout token émis est déjà expiré.
	sender := &recordingSender{}
	svc := NewService(store, issuer, fakeVerifier{}, sender, -time.Hour)
	ctx := context.Background()
	pair := registerVerified(t, svc, sender, "marie@example.org", validPassword, "")
	if _, err := svc.Refresh(ctx, pair.RefreshToken); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("err = %v, attendu ErrInvalidToken (expiré)", err)
	}
}

func TestRefreshReuseRevokesAllTokens(t *testing.T) {
	svc, _, sender := newTestService()
	ctx := context.Background()
	pair := registerVerified(t, svc, sender, "marie@example.org", validPassword, "")
	pair2, err := svc.Refresh(ctx, pair.RefreshToken)
	if err != nil {
		t.Fatalf("Refresh : %v", err)
	}

	// Réutiliser l'ancien token (déjà tourné) = signe de vol → ErrTokenReused
	// et révocation de TOUTE la session : le token le plus récent meurt aussi.
	if _, err := svc.Refresh(ctx, pair.RefreshToken); !errors.Is(err, ErrTokenReused) {
		t.Fatalf("err = %v, attendu ErrTokenReused", err)
	}
	if _, err := svc.Refresh(ctx, pair2.RefreshToken); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("après réutilisation, le dernier token doit être révoqué ; err = %v", err)
	}
}

func TestOAuthLoginCreatesThenReusesAccount(t *testing.T) {
	svc, _, _ := newTestService()
	ctx := context.Background()

	pair1, err := svc.OAuthLogin(ctx, "apple", "apple:sub-42:marie@icloud.example")
	if err != nil {
		t.Fatalf("OAuthLogin : %v", err)
	}
	id1, err := svc.Issuer().ParseAccessToken(pair1.AccessToken)
	if err != nil {
		t.Fatalf("access token : %v", err)
	}

	// Deuxième connexion avec le même sujet → même compte.
	pair2, err := svc.OAuthLogin(ctx, "apple", "apple:sub-42:marie@icloud.example")
	if err != nil {
		t.Fatalf("OAuthLogin (2e) : %v", err)
	}
	id2, err := svc.Issuer().ParseAccessToken(pair2.AccessToken)
	if err != nil {
		t.Fatalf("access token : %v", err)
	}
	if id1 != id2 {
		t.Fatalf("le même sujet OAuth doit retrouver le même compte (%s ≠ %s)", id1, id2)
	}
}

func TestOAuthLoginRejectsInvalidIdentityToken(t *testing.T) {
	svc, _, _ := newTestService()
	_, err := svc.OAuthLogin(context.Background(), "apple", "google:sub:autre@example.org")
	if !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("err = %v, attendu ErrInvalidToken", err)
	}
}

func TestLoginNormalizesEmail(t *testing.T) {
	svc, _, sender := newTestService()
	ctx := context.Background()
	registerVerified(t, svc, sender, "Marie@Example.ORG", validPassword, "")
	// Connexion avec casse et espaces différents → même compte.
	if _, err := svc.Login(ctx, "  marie@example.org ", validPassword); err != nil {
		t.Fatalf("l'email doit être normalisé (casse/espaces) : %v", err)
	}
}

var errInfra = errors.New("panne DB simulée")

// flakyStore force une erreur d'infrastructure sur certaines lectures pour
// vérifier qu'elle n'est pas transformée en erreur d'authentification.
type flakyStore struct {
	*fakeStore
	failCreds   bool
	failRefresh bool
}

func (s *flakyStore) UserWithCredentialsByEmail(ctx context.Context, email string) (User, string, error) {
	if s.failCreds {
		return User{}, "", errInfra
	}
	return s.fakeStore.UserWithCredentialsByEmail(ctx, email)
}

func (s *flakyStore) RefreshTokenByHash(ctx context.Context, tokenHash []byte) (RefreshTokenRecord, error) {
	if s.failRefresh {
		return RefreshTokenRecord{}, errInfra
	}
	return s.fakeStore.RefreshTokenByHash(ctx, tokenHash)
}

func TestLoginPropagatesInfraError(t *testing.T) {
	store := &flakyStore{fakeStore: newFakeStore(), failCreds: true}
	issuer := NewTokenIssuer([]byte("s"), 15*time.Minute, nil)
	svc := NewService(store, issuer, fakeVerifier{}, &recordingSender{}, time.Hour)
	_, err := svc.Login(context.Background(), "marie@example.org", validPassword)
	if !errors.Is(err, errInfra) {
		t.Fatalf("une panne d'infra doit remonter telle quelle (pas ErrInvalidCredentials) : %v", err)
	}
}

func TestRefreshPropagatesInfraError(t *testing.T) {
	store := &flakyStore{fakeStore: newFakeStore(), failRefresh: true}
	issuer := NewTokenIssuer([]byte("s"), 15*time.Minute, nil)
	svc := NewService(store, issuer, fakeVerifier{}, &recordingSender{}, time.Hour)
	_, err := svc.Refresh(context.Background(), "peu-importe")
	if !errors.Is(err, errInfra) {
		t.Fatalf("une panne d'infra doit remonter telle quelle (pas ErrInvalidToken) : %v", err)
	}
}

// unverifiedVerifier simule un fournisseur dont l'email n'est pas vérifié.
type unverifiedVerifier struct{}

func (unverifiedVerifier) Verify(_ context.Context, provider, identityToken string) (Identity, error) {
	parts := strings.SplitN(identityToken, ":", 3)
	if len(parts) != 3 || parts[0] != provider {
		return Identity{}, ErrInvalidToken
	}
	return Identity{Subject: parts[1], Email: parts[2], EmailVerified: false}, nil
}

func TestOAuthLoginRejectsUnverifiedEmail(t *testing.T) {
	store := newFakeStore()
	issuer := NewTokenIssuer([]byte("s"), 15*time.Minute, nil)
	svc := NewService(store, issuer, unverifiedVerifier{}, &recordingSender{}, time.Hour)
	_, err := svc.OAuthLogin(context.Background(), "apple", "apple:sub-1:marie@icloud.example")
	if !errors.Is(err, ErrOAuthEmailNotVerified) {
		t.Fatalf("email non vérifié : err = %v, attendu ErrOAuthEmailNotVerified", err)
	}
}

type notConfiguredVerifier struct{}

func (notConfiguredVerifier) Verify(context.Context, string, string) (Identity, error) {
	return Identity{}, ErrOAuthNotConfigured
}

func TestOAuthLoginPropagatesNotConfigured(t *testing.T) {
	store := newFakeStore()
	issuer := NewTokenIssuer([]byte("s"), 15*time.Minute, nil)
	svc := NewService(store, issuer, notConfiguredVerifier{}, &recordingSender{}, time.Hour)
	_, err := svc.OAuthLogin(context.Background(), "apple", "peu-importe")
	if !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("err = %v, attendu ErrOAuthNotConfigured (pas un 401 trompeur)", err)
	}
}
