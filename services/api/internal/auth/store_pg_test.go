package auth

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

// newTestPgStore ouvre le Postgres de test (TEST_DATABASE_URL), applique les
// migrations et vide les tables. Les tests sont skippés si la variable est
// absente — en local : make db-test-up && make test-integration.
func newTestPgStore(t *testing.T) *PgStore {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL absente : test d'intégration skippé")
	}

	sqlDB, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatalf("ouverture : %v", err)
	}
	t.Cleanup(func() { _ = sqlDB.Close() })
	goose.SetLogger(goose.NopLogger())
	if err := goose.SetDialect("postgres"); err != nil {
		t.Fatalf("goose dialect : %v", err)
	}
	if err := goose.Up(sqlDB, "../../migrations"); err != nil {
		t.Fatalf("migrations : %v", err)
	}
	if _, err := sqlDB.Exec(`TRUNCATE users CASCADE`); err != nil {
		t.Fatalf("truncate : %v", err)
	}

	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("pool : %v", err)
	}
	t.Cleanup(pool.Close)
	return NewPgStore(pool)
}

func TestPgCreateUserWithPasswordAndDuplicate(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()

	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "hash", "Marie")
	if err != nil {
		t.Fatalf("CreateUserWithPassword : %v", err)
	}
	if u.ID == "" || u.Email != "marie@example.org" || u.DisplayName != "Marie" {
		t.Fatalf("utilisateur inattendu : %+v", u)
	}

	if _, err := store.CreateUserWithPassword(ctx, "marie@example.org", "h2", ""); !errors.Is(err, ErrEmailTaken) {
		t.Fatalf("doublon : err = %v, attendu ErrEmailTaken", err)
	}
}

func TestPgUserLookups(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()

	created, err := store.CreateUserWithPassword(ctx, "marie@example.org", "le-hash", "Marie")
	if err != nil {
		t.Fatalf("création : %v", err)
	}

	u, hash, err := store.UserWithCredentialsByEmail(ctx, "marie@example.org")
	if err != nil {
		t.Fatalf("UserWithCredentialsByEmail : %v", err)
	}
	if u.ID != created.ID || hash != "le-hash" {
		t.Fatalf("résultat inattendu : %+v / %q", u, hash)
	}

	if _, _, err := store.UserWithCredentialsByEmail(ctx, "absente@example.org"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("email inconnu : err = %v, attendu ErrNotFound", err)
	}

	byID, err := store.UserByID(ctx, created.ID)
	if err != nil || byID.Email != "marie@example.org" {
		t.Fatalf("UserByID : %+v, %v", byID, err)
	}
	if _, err := store.UserByID(ctx, "00000000-0000-0000-0000-000000000000"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("id inconnu : err = %v, attendu ErrNotFound", err)
	}
}

func TestPgFindOrCreateOAuthUser(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()

	u1, err := store.FindOrCreateOAuthUser(ctx, "apple", "sub-42", "marie@icloud.example")
	if err != nil {
		t.Fatalf("FindOrCreateOAuthUser : %v", err)
	}
	u2, err := store.FindOrCreateOAuthUser(ctx, "apple", "sub-42", "marie@icloud.example")
	if err != nil {
		t.Fatalf("FindOrCreateOAuthUser (2e) : %v", err)
	}
	if u1.ID != u2.ID {
		t.Fatalf("le même sujet doit retrouver le même compte (%s ≠ %s)", u1.ID, u2.ID)
	}

	// Même email déjà inscrit par mot de passe → l'identité est liée au
	// compte existant (emails Apple/Google vérifiés par le fournisseur).
	pw, err := store.CreateUserWithPassword(ctx, "paul@example.org", "h", "Paul")
	if err != nil {
		t.Fatalf("création : %v", err)
	}
	linked, err := store.FindOrCreateOAuthUser(ctx, "google", "sub-g-1", "paul@example.org")
	if err != nil {
		t.Fatalf("FindOrCreateOAuthUser (liaison) : %v", err)
	}
	if linked.ID != pw.ID {
		t.Fatalf("l'identité OAuth doit se lier au compte email existant (%s ≠ %s)", linked.ID, pw.ID)
	}
}

func TestPgRefreshTokenLifecycle(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()
	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "h", "")
	if err != nil {
		t.Fatalf("création : %v", err)
	}
	expires := time.Now().Add(time.Hour).UTC()
	hash1 := bytes.Repeat([]byte{0x01}, 32)
	hash2 := bytes.Repeat([]byte{0x02}, 32)

	id1, err := store.InsertRefreshToken(ctx, u.ID, hash1, "iPhone de Marie", expires)
	if err != nil {
		t.Fatalf("InsertRefreshToken : %v", err)
	}

	rec, err := store.RefreshTokenByHash(ctx, hash1)
	if err != nil {
		t.Fatalf("RefreshTokenByHash : %v", err)
	}
	if rec.ID != id1 || rec.UserID != u.ID || rec.RevokedAt != nil || rec.ReplacedBy != nil {
		t.Fatalf("enregistrement inattendu : %+v", rec)
	}
	if _, err := store.RefreshTokenByHash(ctx, bytes.Repeat([]byte{0xff}, 32)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("hash inconnu : err = %v, attendu ErrNotFound", err)
	}

	// Rotation : l'ancien est révoqué et pointe vers le nouveau.
	id2, err := store.RotateRefreshToken(ctx, id1, u.ID, hash2, expires)
	if err != nil {
		t.Fatalf("RotateRefreshToken : %v", err)
	}
	old, err := store.RefreshTokenByHash(ctx, hash1)
	if err != nil {
		t.Fatalf("relecture ancien : %v", err)
	}
	if old.RevokedAt == nil || old.ReplacedBy == nil || *old.ReplacedBy != id2 {
		t.Fatalf("l'ancien token doit être révoqué et remplacé : %+v", old)
	}
	fresh, err := store.RefreshTokenByHash(ctx, hash2)
	if err != nil || fresh.RevokedAt != nil {
		t.Fatalf("le nouveau token doit être actif : %+v, %v", fresh, err)
	}

	// Révocation globale.
	if err := store.RevokeAllRefreshTokens(ctx, u.ID); err != nil {
		t.Fatalf("RevokeAllRefreshTokens : %v", err)
	}
	revoked, err := store.RefreshTokenByHash(ctx, hash2)
	if err != nil {
		t.Fatalf("relecture : %v", err)
	}
	if revoked.RevokedAt == nil {
		t.Fatal("tous les tokens actifs doivent être révoqués")
	}
}
