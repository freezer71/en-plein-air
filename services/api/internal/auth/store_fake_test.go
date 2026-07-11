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
	users         map[string]User   // id → user
	emails        map[string]string // email → id
	passwords     map[string]string // user id → hash
	oauth         map[string]string // provider|subject → user id
	refreshTokens map[string]*RefreshTokenRecord
	nextID        int
}

func newFakeStore() *fakeStore {
	return &fakeStore{
		users:         map[string]User{},
		emails:        map[string]string{},
		passwords:     map[string]string{},
		oauth:         map[string]string{},
		refreshTokens: map[string]*RefreshTokenRecord{},
	}
}

func (f *fakeStore) newID() string {
	f.nextID++
	return fmt.Sprintf("id-%d", f.nextID)
}

func (f *fakeStore) CreateUserWithPassword(_ context.Context, email, passwordHash, displayName string) (User, error) {
	if _, taken := f.emails[email]; taken {
		return User{}, ErrEmailTaken
	}
	u := User{ID: f.newID(), Email: email, DisplayName: displayName, Role: "user"}
	f.users[u.ID] = u
	f.emails[email] = u.ID
	f.passwords[u.ID] = passwordHash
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

func (f *fakeStore) FindOrCreateOAuthUser(_ context.Context, provider, subject, email string) (User, error) {
	key := provider + "|" + subject
	if id, ok := f.oauth[key]; ok {
		return f.users[id], nil
	}
	u := User{ID: f.newID(), Email: email, Role: "user"}
	f.users[u.ID] = u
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
	now := time.Now()
	newID := f.newID()
	for _, rec := range f.refreshTokens {
		if rec.ID == oldID {
			rec.RevokedAt = &now
			rec.ReplacedBy = &newID
		}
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

// fakeVerifier simule la vérification des identity tokens Apple/Google :
// il accepte les tokens de la forme "<provider>:<subject>:<email>".
type fakeVerifier struct{}

func (fakeVerifier) Verify(_ context.Context, provider, identityToken string) (Identity, error) {
	parts := strings.SplitN(identityToken, ":", 3)
	if len(parts) != 3 || parts[0] != provider {
		return Identity{}, ErrInvalidToken
	}
	return Identity{Subject: parts[1], Email: parts[2]}, nil
}
