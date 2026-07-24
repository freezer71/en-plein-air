package auth

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"
)

func TestPgUserVerificationFlags(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()

	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "hash", "Marie", "")
	if err != nil {
		t.Fatalf("création : %v", err)
	}
	// Un compte mot de passe démarre non vérifié, avec un mot de passe.
	byEmail, err := store.UserByEmail(ctx, "marie@example.org")
	if err != nil {
		t.Fatalf("UserByEmail : %v", err)
	}
	if byEmail.ID != u.ID || byEmail.EmailVerified || !byEmail.HasPassword {
		t.Fatalf("attendu non vérifié + hasPassword : %+v", byEmail)
	}

	if err := store.SetEmailVerified(ctx, u.ID); err != nil {
		t.Fatalf("SetEmailVerified : %v", err)
	}
	verified, err := store.UserByID(ctx, u.ID)
	if err != nil || !verified.EmailVerified {
		t.Fatalf("email doit être vérifié après SetEmailVerified : %+v, %v", verified, err)
	}

	// Un compte OAuth est vérifié par le fournisseur et sans mot de passe.
	oauth, err := store.FindOrCreateOAuthUser(ctx, "apple", "sub-1", "paul@icloud.example", true)
	if err != nil {
		t.Fatalf("OAuth : %v", err)
	}
	got, err := store.UserByID(ctx, oauth.ID)
	if err != nil || !got.EmailVerified || got.HasPassword {
		t.Fatalf("compte OAuth attendu vérifié + sans mot de passe : %+v, %v", got, err)
	}

	if _, err := store.UserByEmail(ctx, "inconnu@example.org"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("email inconnu : err = %v, attendu ErrNotFound", err)
	}
}

func TestPgVerificationCodeLifecycle(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()
	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "h", "", "")
	if err != nil {
		t.Fatalf("création : %v", err)
	}
	expires := time.Now().Add(15 * time.Minute).UTC()
	hash := bytes.Repeat([]byte{0x42}, 32)
	if err := store.InsertVerificationCode(ctx, u.ID, hash, expires); err != nil {
		t.Fatalf("InsertVerificationCode : %v", err)
	}

	rec, err := store.LatestVerificationCode(ctx, u.ID)
	if err != nil {
		t.Fatalf("LatestVerificationCode : %v", err)
	}
	if !bytes.Equal(rec.CodeHash, hash) || rec.Attempts != 0 || rec.ConsumedAt != nil {
		t.Fatalf("code inattendu : %+v", rec)
	}

	n, err := store.IncrementVerificationAttempts(ctx, rec.ID)
	if err != nil || n != 1 {
		t.Fatalf("IncrementVerificationAttempts : n = %d, err = %v", n, err)
	}

	if err := store.ConsumeVerificationCode(ctx, rec.ID); err != nil {
		t.Fatalf("ConsumeVerificationCode : %v", err)
	}
	// Deuxième consommation (course) → ErrInvalidCode.
	if err := store.ConsumeVerificationCode(ctx, rec.ID); !errors.Is(err, ErrInvalidCode) {
		t.Fatalf("double consommation : err = %v, attendu ErrInvalidCode", err)
	}

	// Un nouveau code invalide l'ancien (un seul valide à la fois).
	hash2 := bytes.Repeat([]byte{0x43}, 32)
	if err := store.InsertVerificationCode(ctx, u.ID, hash2, expires); err != nil {
		t.Fatalf("InsertVerificationCode (2) : %v", err)
	}
	latest, err := store.LatestVerificationCode(ctx, u.ID)
	if err != nil || !bytes.Equal(latest.CodeHash, hash2) {
		t.Fatalf("le dernier code doit être le plus récent : %+v, %v", latest, err)
	}
	var count int
	if err := store.pool.QueryRow(ctx,
		`SELECT count(*) FROM email_verification_codes WHERE user_id = $1`, u.ID,
	).Scan(&count); err != nil {
		t.Fatalf("count : %v", err)
	}
	if count != 1 {
		t.Fatalf("un seul code doit subsister, trouvé %d", count)
	}
}

func TestPgAccountUpdates(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()
	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "vieux-hash", "Marie", "")
	if err != nil {
		t.Fatalf("création : %v", err)
	}

	updated, err := store.UpdateDisplayName(ctx, u.ID, "Marie des Cimes")
	if err != nil || updated.DisplayName != "Marie des Cimes" {
		t.Fatalf("UpdateDisplayName : %+v, %v", updated, err)
	}

	hash, err := store.CredentialsByUserID(ctx, u.ID)
	if err != nil || hash != "vieux-hash" {
		t.Fatalf("CredentialsByUserID : %q, %v", hash, err)
	}
	if err := store.UpdatePassword(ctx, u.ID, "nouveau-hash"); err != nil {
		t.Fatalf("UpdatePassword : %v", err)
	}
	if hash, _ := store.CredentialsByUserID(ctx, u.ID); hash != "nouveau-hash" {
		t.Fatalf("le mot de passe doit être mis à jour, obtenu %q", hash)
	}

	// Compte OAuth : pas de credentials.
	oauth, err := store.FindOrCreateOAuthUser(ctx, "apple", "sub-x", "paul@icloud.example", true)
	if err != nil {
		t.Fatalf("OAuth : %v", err)
	}
	if _, err := store.CredentialsByUserID(ctx, oauth.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("compte OAuth sans mot de passe : err = %v, attendu ErrNotFound", err)
	}
}

func TestPgDeleteUserCascades(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()
	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "h", "", "")
	if err != nil {
		t.Fatalf("création : %v", err)
	}
	if _, err := store.InsertRefreshToken(ctx, u.ID, bytes.Repeat([]byte{0x55}, 32), "", time.Now().Add(time.Hour).UTC()); err != nil {
		t.Fatalf("InsertRefreshToken : %v", err)
	}
	if err := store.InsertVerificationCode(ctx, u.ID, bytes.Repeat([]byte{0x56}, 32), time.Now().Add(time.Hour).UTC()); err != nil {
		t.Fatalf("InsertVerificationCode : %v", err)
	}

	if err := store.DeleteUser(ctx, u.ID); err != nil {
		t.Fatalf("DeleteUser : %v", err)
	}
	if _, err := store.UserByID(ctx, u.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("compte supprimé : err = %v, attendu ErrNotFound", err)
	}
	// Le cascade a purgé credentials, refresh tokens et codes de vérification.
	for _, table := range []string{"credentials", "refresh_tokens", "email_verification_codes"} {
		var count int
		if err := store.pool.QueryRow(ctx,
			`SELECT count(*) FROM `+table+` WHERE user_id = $1`, u.ID,
		).Scan(&count); err != nil {
			t.Fatalf("count %s : %v", table, err)
		}
		if count != 0 {
			t.Fatalf("%s : %d ligne(s) subsistante(s) après suppression (cascade attendu)", table, count)
		}
	}

	// Suppression d'un compte inexistant → ErrNotFound.
	if err := store.DeleteUser(ctx, "00000000-0000-0000-0000-000000000000"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("suppression compte inexistant : err = %v, attendu ErrNotFound", err)
	}
}
