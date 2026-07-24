package auth

import (
	"context"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
)

// fakeStore est une implémentation en mémoire de Store pour les tests du
// service. Elle reproduit les contrats (unicité d'email, rotation atomique)
// sans base de données.
type fakeStore struct {
	users             map[string]User   // id → user
	emails            map[string]string // email → id
	passwords         map[string]string // user id → hash
	oauth             map[string]string // provider|subject → user id
	refreshTokens     map[string]*RefreshTokenRecord
	verificationCodes map[string]*VerificationCodeRecord // id → rec (au plus un par user)
	consents          map[string]string                 // userID → version des CGU acceptée
	nextID            int
}

func newFakeStore() *fakeStore {
	return &fakeStore{
		users:             map[string]User{},
		emails:            map[string]string{},
		passwords:         map[string]string{},
		oauth:             map[string]string{},
		refreshTokens:     map[string]*RefreshTokenRecord{},
		verificationCodes: map[string]*VerificationCodeRecord{},
		consents:          map[string]string{},
	}
}

func (f *fakeStore) newID() string {
	f.nextID++
	return fmt.Sprintf("id-%d", f.nextID)
}

func (f *fakeStore) CreateUserWithPassword(_ context.Context, email, passwordHash, displayName, consentVersion string) (User, error) {
	if _, taken := f.emails[email]; taken {
		return User{}, ErrEmailTaken
	}
	u := User{ID: f.newID(), Email: email, DisplayName: displayName, Role: "user", HasPassword: true}
	f.users[u.ID] = u
	f.emails[email] = u.ID
	f.passwords[u.ID] = passwordHash
	if consentVersion != "" {
		f.consents[u.ID] = consentVersion
	}
	return u, nil
}

func (f *fakeStore) UserWithCredentialsByEmail(_ context.Context, email string) (User, string, error) {
	id, ok := f.emails[email]
	if !ok {
		return User{}, "", ErrNotFound
	}
	return f.users[id], f.passwords[id], nil
}

func (f *fakeStore) UserByID(_ context.Context, id string) (User, error) {
	u, ok := f.users[id]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

func (f *fakeStore) FindOrCreateOAuthUser(_ context.Context, provider, subject, email string, emailVerified bool) (User, error) {
	key := provider + "|" + subject
	if id, ok := f.oauth[key]; ok {
		return f.users[id], nil
	}
	// Aucune identité liée : la résolution par email exige un email présent et
	// vérifié (miroir du contrat de PgStore).
	email = strings.TrimSpace(email)
	if email == "" {
		return User{}, ErrOAuthEmailRequired
	}
	if !emailVerified {
		return User{}, ErrOAuthEmailNotVerified
	}
	if id, ok := f.emails[email]; ok {
		f.oauth[key] = id
		return f.users[id], nil
	}
	// Compte créé via OAuth : email vérifié par le fournisseur, pas de mot de passe.
	u := User{ID: f.newID(), Email: email, Role: "user", EmailVerified: true}
	f.users[u.ID] = u
	f.emails[email] = u.ID
	f.oauth[key] = u.ID
	return u, nil
}

func (f *fakeStore) InsertRefreshToken(_ context.Context, userID string, tokenHash []byte, deviceName string, expiresAt time.Time) (string, error) {
	id := f.newID()
	f.refreshTokens[hex.EncodeToString(tokenHash)] = &RefreshTokenRecord{
		ID: id, UserID: userID, ExpiresAt: expiresAt,
	}
	return id, nil
}

func (f *fakeStore) RefreshTokenByHash(_ context.Context, tokenHash []byte) (RefreshTokenRecord, error) {
	rec, ok := f.refreshTokens[hex.EncodeToString(tokenHash)]
	if !ok {
		return RefreshTokenRecord{}, ErrNotFound
	}
	return *rec, nil
}

func (f *fakeStore) RotateRefreshToken(_ context.Context, oldID, userID string, newHash []byte, expiresAt time.Time) (string, error) {
	var old *RefreshTokenRecord
	for _, rec := range f.refreshTokens {
		if rec.ID == oldID {
			old = rec
			break
		}
	}
	if old != nil && old.RevokedAt != nil {
		// Ancien token déjà révoqué : rotation concurrente / réutilisation.
		return "", ErrTokenReused
	}
	now := time.Now()
	newID := f.newID()
	if old != nil {
		old.RevokedAt = &now
		old.ReplacedBy = &newID
	}
	f.refreshTokens[hex.EncodeToString(newHash)] = &RefreshTokenRecord{
		ID: newID, UserID: userID, ExpiresAt: expiresAt,
	}
	return newID, nil
}

func (f *fakeStore) RevokeAllRefreshTokens(_ context.Context, userID string) error {
	now := time.Now()
	for _, rec := range f.refreshTokens {
		if rec.UserID == userID && rec.RevokedAt == nil {
			rec.RevokedAt = &now
		}
	}
	return nil
}

func (f *fakeStore) RevokeRefreshToken(_ context.Context, tokenHash []byte) error {
	if rec, ok := f.refreshTokens[hex.EncodeToString(tokenHash)]; ok && rec.RevokedAt == nil {
		now := time.Now()
		rec.RevokedAt = &now
	}
	return nil
}

func (f *fakeStore) PurgeExpiredRefreshTokens(_ context.Context) error {
	now := time.Now()
	for k, rec := range f.refreshTokens {
		if rec.ExpiresAt.Before(now) {
			delete(f.refreshTokens, k)
		}
	}
	return nil
}

func (f *fakeStore) UserByEmail(_ context.Context, email string) (User, error) {
	id, ok := f.emails[email]
	if !ok {
		return User{}, ErrNotFound
	}
	return f.users[id], nil
}

func (f *fakeStore) UpdateDisplayName(_ context.Context, userID, displayName string) (User, error) {
	u, ok := f.users[userID]
	if !ok {
		return User{}, ErrNotFound
	}
	u.DisplayName = displayName
	f.users[userID] = u
	return u, nil
}

func (f *fakeStore) CredentialsByUserID(_ context.Context, userID string) (string, error) {
	hash, ok := f.passwords[userID]
	if !ok {
		return "", ErrNotFound
	}
	return hash, nil
}

func (f *fakeStore) UpdatePassword(_ context.Context, userID, passwordHash string) error {
	if _, ok := f.passwords[userID]; !ok {
		return ErrNotFound
	}
	f.passwords[userID] = passwordHash
	return nil
}

func (f *fakeStore) DeleteUser(_ context.Context, userID string) error {
	u, ok := f.users[userID]
	if !ok {
		return ErrNotFound
	}
	delete(f.users, userID)
	delete(f.emails, u.Email)
	delete(f.passwords, userID)
	for k, id := range f.oauth {
		if id == userID {
			delete(f.oauth, k)
		}
	}
	for k, rec := range f.refreshTokens {
		if rec.UserID == userID {
			delete(f.refreshTokens, k)
		}
	}
	for k, rec := range f.verificationCodes {
		if rec.UserID == userID {
			delete(f.verificationCodes, k)
		}
	}
	return nil
}

func (f *fakeStore) SetEmailVerified(_ context.Context, userID string) error {
	u, ok := f.users[userID]
	if !ok {
		return ErrNotFound
	}
	u.EmailVerified = true
	f.users[userID] = u
	return nil
}

func (f *fakeStore) InsertVerificationCode(_ context.Context, userID string, codeHash []byte, expiresAt time.Time) error {
	// Invalide les codes actifs existants du user (un seul valide à la fois).
	for id, rec := range f.verificationCodes {
		if rec.UserID == userID {
			delete(f.verificationCodes, id)
		}
	}
	id := f.newID()
	f.verificationCodes[id] = &VerificationCodeRecord{
		ID: id, UserID: userID, CodeHash: codeHash, ExpiresAt: expiresAt,
	}
	return nil
}

func (f *fakeStore) LatestVerificationCode(_ context.Context, userID string) (VerificationCodeRecord, error) {
	for _, rec := range f.verificationCodes {
		if rec.UserID == userID {
			return *rec, nil
		}
	}
	return VerificationCodeRecord{}, ErrNotFound
}

func (f *fakeStore) ConsumeVerificationCode(_ context.Context, id string) error {
	rec, ok := f.verificationCodes[id]
	if !ok || rec.ConsumedAt != nil {
		return ErrInvalidCode
	}
	now := time.Now()
	rec.ConsumedAt = &now
	return nil
}

func (f *fakeStore) IncrementVerificationAttempts(_ context.Context, id string) (int, error) {
	rec, ok := f.verificationCodes[id]
	if !ok {
		return 0, ErrNotFound
	}
	rec.Attempts++
	return rec.Attempts, nil
}

// fakeVerifier simule la vérification des identity tokens Apple/Google :
// il accepte les tokens de la forme "<provider>:<subject>:<email>".
type fakeVerifier struct{}

func (fakeVerifier) Verify(_ context.Context, provider, identityToken string) (Identity, error) {
	parts := strings.SplitN(identityToken, ":", 3)
	if len(parts) != 3 || parts[0] != provider {
		return Identity{}, ErrInvalidToken
	}
	// Les fournisseurs réels (Apple/Google) livrent des emails vérifiés ; le
	// fake fait de même pour rester dans le cas nominal.
	return Identity{Subject: parts[1], Email: parts[2], EmailVerified: true}, nil
}
