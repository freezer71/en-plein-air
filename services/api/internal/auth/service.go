package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/mail"
	"strings"
	"time"

	mailer "enpleinair/api/internal/email"
)

const (
	minPasswordLength = 12
	// maxPasswordLength borne le coût du hachage argon2id : un mot de passe
	// démesuré est un vecteur de déni de service (temps CPU/mémoire).
	maxPasswordLength = 512
	// maxDisplayNameLength borne le nom d'affichage.
	maxDisplayNameLength = 100

	// Vérification d'email : TTL court + plafond de tentatives compensent la
	// faible entropie d'un code à 6 chiffres.
	verifyCodeTTL     = 15 * time.Minute
	maxVerifyAttempts = 5
	// resendThrottle limite le renvoi d'un code (anti-spam).
	resendThrottle = 60 * time.Second
)

// ConsentTerms : type de consentement stocké dans la table `consents`.
const ConsentTerms = "terms_of_service"

// TermsVersion identifie la version des CGU acceptée à l'inscription. À tenir
// synchronisée avec `LEGAL.lastUpdated` du site (apps/web/src/lib/legal.ts) :
// une révision des CGU doit changer cette date pour que les preuves de
// consentement restent interprétables.
const TermsVersion = "2026-07-25"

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
	sender     mailer.Sender
	refreshTTL time.Duration
	now        func() time.Time
}

func NewService(store Store, issuer *TokenIssuer, verifier IdentityVerifier, sender mailer.Sender, refreshTTL time.Duration) *Service {
	return &Service{
		store:      store,
		issuer:     issuer,
		verifier:   verifier,
		sender:     sender,
		refreshTTL: refreshTTL,
		now:        time.Now,
	}
}

func (s *Service) Issuer() *TokenIssuer { return s.issuer }

func (s *Service) User(ctx context.Context, id string) (User, error) {
	return s.store.UserByID(ctx, id)
}

// Register crée le compte (email non vérifié) et envoie un code de vérification
// par email. Il ne délivre PAS de tokens : la connexion n'est possible qu'après
// vérification via VerifyEmail (modèle bloquant).
//
// termsAccepted enregistre la preuve d'acceptation des CGU (RGPD art. 7, et
// exigence App Store 1.2 pour le contenu publié). Le champ est optionnel côté
// serveur à dessein : les builds mobiles déjà en review ne l'envoient pas et ne
// doivent pas se retrouver incapables d'inscrire. Ce sont les formulaires qui
// le rendent obligatoire.
func (s *Service) Register(ctx context.Context, email, password, displayName string, termsAccepted bool) error {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return ErrInvalidEmail
	}
	if len(password) < minPasswordLength || len(password) > maxPasswordLength {
		return ErrWeakPassword
	}
	hash, err := HashPassword(password)
	if err != nil {
		return fmt.Errorf("hachage : %w", err)
	}
	consentVersion := ""
	if termsAccepted {
		consentVersion = TermsVersion
	}
	user, err := s.store.CreateUserWithPassword(ctx, normEmail, hash, displayName, consentVersion)
	if err != nil {
		return err
	}
	return s.sendVerificationCode(ctx, user.ID, user.Email)
}

// RegisterVerified crée un compte DÉJÀ vérifié et retourne directement une
// paire de tokens, sans envoi d'email. Réservé aux tests d'intégration des
// autres domaines (trails, trips) qui ont besoin d'un utilisateur authentifié
// sans rejouer le flux de vérification par code. Aucun endpoint ne l'expose.
func (s *Service) RegisterVerified(ctx context.Context, email, password, displayName string) (TokenPair, error) {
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
	user, err := s.store.CreateUserWithPassword(ctx, normEmail, hash, displayName, "")
	if err != nil {
		return TokenPair{}, err
	}
	if err := s.store.SetEmailVerified(ctx, user.ID); err != nil {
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
	// La connexion est refusée tant que l'email n'est pas vérifié. Ce signal
	// n'est renvoyé qu'après un mot de passe correct : seul le propriétaire du
	// compte l'observe, donc pas d'énumération.
	if !user.EmailVerified {
		return TokenPair{}, ErrEmailNotVerified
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

// sendVerificationCode génère un code, le persiste (haché) et l'envoie par email.
func (s *Service) sendVerificationCode(ctx context.Context, userID, toEmail string) error {
	code, err := NewVerificationCode()
	if err != nil {
		return err
	}
	if err := s.store.InsertVerificationCode(ctx, userID, HashCode(code), s.now().Add(verifyCodeTTL)); err != nil {
		return fmt.Errorf("persistance du code de vérification : %w", err)
	}
	subject, html, text := verificationEmailContent(code)
	if err := s.sender.Send(ctx, mailer.Message{To: toEmail, Subject: subject, HTML: html, Text: text}); err != nil {
		return fmt.Errorf("envoi du code de vérification : %w", err)
	}
	return nil
}

func verificationEmailContent(code string) (subject, html, text string) {
	subject = "Votre code de vérification En Plein Air"
	text = fmt.Sprintf(
		"Bienvenue sur En Plein Air !\n\nVotre code de vérification est : %s\n\nIl expire dans 15 minutes. Si vous n'êtes pas à l'origine de cette inscription, ignorez cet email.",
		code,
	)
	html = fmt.Sprintf(
		`<p>Bienvenue sur <strong>En Plein Air</strong>&nbsp;!</p>`+
			`<p>Votre code de vérification est&nbsp;:</p>`+
			`<p style="font-size:28px;font-weight:700;letter-spacing:6px">%s</p>`+
			`<p>Il expire dans 15&nbsp;minutes. Si vous n'êtes pas à l'origine de cette inscription, ignorez cet email.</p>`,
		code,
	)
	return subject, html, text
}

// VerifyEmail valide le code reçu par email : succès ⇒ email marqué vérifié et
// nouvelle paire de tokens (l'utilisateur est connecté). Endpoint public : les
// erreurs restent neutres pour ne pas révéler l'existence d'un compte.
func (s *Service) VerifyEmail(ctx context.Context, email, code string) (TokenPair, error) {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return TokenPair{}, ErrInvalidCode
	}
	user, err := s.store.UserByEmail(ctx, normEmail)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return TokenPair{}, ErrInvalidCode
		}
		return TokenPair{}, err
	}
	if user.EmailVerified {
		// Déjà vérifié : on ne délivre pas de tokens sans code valide (le compte
		// peut simplement se connecter).
		return TokenPair{}, ErrInvalidCode
	}
	rec, err := s.store.LatestVerificationCode(ctx, user.ID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return TokenPair{}, ErrInvalidCode
		}
		return TokenPair{}, err
	}
	if rec.Attempts >= maxVerifyAttempts {
		return TokenPair{}, ErrTooManyAttempts
	}
	if rec.ConsumedAt != nil || s.now().After(rec.ExpiresAt) {
		return TokenPair{}, ErrInvalidCode
	}
	if subtle.ConstantTimeCompare(rec.CodeHash, HashCode(code)) != 1 {
		attempts, _ := s.store.IncrementVerificationAttempts(ctx, rec.ID)
		if attempts >= maxVerifyAttempts {
			return TokenPair{}, ErrTooManyAttempts
		}
		return TokenPair{}, ErrInvalidCode
	}
	if err := s.store.ConsumeVerificationCode(ctx, rec.ID); err != nil {
		// 0 ligne ⇒ code déjà consommé (course) : traité comme invalide par le store.
		return TokenPair{}, err
	}
	if err := s.store.SetEmailVerified(ctx, user.ID); err != nil {
		return TokenPair{}, err
	}
	return s.issuePair(ctx, user.ID)
}

// ResendVerification renvoie un code à un compte non encore vérifié. Réponse
// toujours neutre (pas d'énumération) : un email inconnu ou déjà vérifié ne
// produit rien mais n'est pas une erreur.
func (s *Service) ResendVerification(ctx context.Context, email string) error {
	normEmail, err := normalizeEmail(email)
	if err != nil {
		return nil
	}
	user, err := s.store.UserByEmail(ctx, normEmail)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		return err
	}
	if user.EmailVerified {
		return nil
	}
	// Anti-spam : si un code a été émis très récemment, ne pas en renvoyer.
	// created ≈ expires - TTL (on ne stocke pas created_at séparément).
	if rec, err := s.store.LatestVerificationCode(ctx, user.ID); err == nil {
		created := rec.ExpiresAt.Add(-verifyCodeTTL)
		if s.now().Sub(created) < resendThrottle {
			return nil
		}
	}
	return s.sendVerificationCode(ctx, user.ID, user.Email)
}

// UpdateProfile met à jour le nom d'affichage de l'utilisateur.
func (s *Service) UpdateProfile(ctx context.Context, userID, displayName string) (User, error) {
	displayName = strings.TrimSpace(displayName)
	if len([]rune(displayName)) > maxDisplayNameLength {
		return User{}, ErrInvalidDisplayName
	}
	return s.store.UpdateDisplayName(ctx, userID, displayName)
}

// ChangePassword vérifie le mot de passe actuel, applique le nouveau, révoque
// toutes les sessions (autres appareils inclus) puis délivre une nouvelle paire
// de tokens à la session courante.
func (s *Service) ChangePassword(ctx context.Context, userID, current, newPwd string) (TokenPair, error) {
	hash, err := s.store.CredentialsByUserID(ctx, userID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return TokenPair{}, ErrNoPassword
		}
		return TokenPair{}, err
	}
	ok, err := VerifyPassword(current, hash)
	if err != nil || !ok {
		return TokenPair{}, ErrWrongPassword
	}
	if len(newPwd) < minPasswordLength || len(newPwd) > maxPasswordLength {
		return TokenPair{}, ErrWeakPassword
	}
	newHash, err := HashPassword(newPwd)
	if err != nil {
		return TokenPair{}, fmt.Errorf("hachage : %w", err)
	}
	if err := s.store.UpdatePassword(ctx, userID, newHash); err != nil {
		return TokenPair{}, err
	}
	if err := s.store.RevokeAllRefreshTokens(ctx, userID); err != nil {
		return TokenPair{}, err
	}
	return s.issuePair(ctx, userID)
}

// DeleteAccount efface définitivement le compte (droit à l'effacement RGPD).
// Le DELETE cascade sur toutes les données liées (credentials, refresh tokens,
// traces GPS, sorties, favoris…).
func (s *Service) DeleteAccount(ctx context.Context, userID string) error {
	return s.store.DeleteUser(ctx, userID)
}
