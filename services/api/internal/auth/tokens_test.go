package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"errors"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

var testNow = time.Date(2026, 7, 9, 12, 0, 0, 0, time.UTC)

func testIssuer(secret string) *TokenIssuer {
	return NewTokenIssuer([]byte(secret), 15*time.Minute, func() time.Time { return testNow })
}

func TestAccessTokenRoundtrip(t *testing.T) {
	issuer := testIssuer("secret-1")
	token, err := issuer.IssueAccessToken("user-123")
	if err != nil {
		t.Fatalf("IssueAccessToken : %v", err)
	}
	userID, err := issuer.ParseAccessToken(token)
	if err != nil {
		t.Fatalf("ParseAccessToken : %v", err)
	}
	if userID != "user-123" {
		t.Fatalf("userID = %q, attendu user-123", userID)
	}
}

func TestAccessTokenRejectsWrongSecret(t *testing.T) {
	token, err := testIssuer("secret-1").IssueAccessToken("user-123")
	if err != nil {
		t.Fatalf("IssueAccessToken : %v", err)
	}
	if _, err := testIssuer("secret-2").ParseAccessToken(token); err == nil {
		t.Fatal("un token signé avec un autre secret doit être rejeté")
	}
}

func TestAccessTokenExpires(t *testing.T) {
	issuer := NewTokenIssuer([]byte("s"), 15*time.Minute, func() time.Time { return testNow })
	token, err := issuer.IssueAccessToken("user-123")
	if err != nil {
		t.Fatalf("IssueAccessToken : %v", err)
	}
	// Un vérificateur dont l'horloge est 16 minutes plus tard doit rejeter.
	later := NewTokenIssuer([]byte("s"), 15*time.Minute, func() time.Time { return testNow.Add(16 * time.Minute) })
	if _, err := later.ParseAccessToken(token); err == nil {
		t.Fatal("un token expiré doit être rejeté")
	}
	// À 14 minutes, il est encore valide.
	within := NewTokenIssuer([]byte("s"), 15*time.Minute, func() time.Time { return testNow.Add(14 * time.Minute) })
	if _, err := within.ParseAccessToken(token); err != nil {
		t.Fatalf("un token non expiré doit être accepté : %v", err)
	}
}

func TestParseAccessTokenRejectsGarbage(t *testing.T) {
	if _, err := testIssuer("s").ParseAccessToken("pas.un.jwt"); err == nil {
		t.Fatal("une chaîne arbitraire doit être rejetée")
	}
}

// Un attaquant qui forge un token alg=none (aucune signature) ne doit jamais
// être accepté : ParseAccessToken restreint les méthodes à HS256.
func TestParseAccessTokenRejectsAlgNone(t *testing.T) {
	claims := jwt.RegisteredClaims{
		Subject:   "user-123",
		ExpiresAt: jwt.NewNumericDate(testNow.Add(time.Hour)),
	}
	forged, err := jwt.NewWithClaims(jwt.SigningMethodNone, claims).SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatalf("forge alg=none : %v", err)
	}
	if _, err := testIssuer("secret-1").ParseAccessToken(forged); err == nil {
		t.Fatal("un token alg=none doit être rejeté")
	}
}

// Un token signé RS256 (algorithme asymétrique) ne doit pas être accepté :
// seul HS256 avec le secret partagé est autorisé (défense contre la confusion
// d'algorithme).
func TestParseAccessTokenRejectsRS256(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("génération clé RSA : %v", err)
	}
	claims := jwt.RegisteredClaims{
		Subject:   "user-123",
		ExpiresAt: jwt.NewNumericDate(testNow.Add(time.Hour)),
	}
	forged, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
	if err != nil {
		t.Fatalf("forge RS256 : %v", err)
	}
	if _, err := testIssuer("secret-1").ParseAccessToken(forged); err == nil {
		t.Fatal("un token RS256 doit être rejeté (seul HS256 est accepté)")
	}
}

func TestOIDCVerifierRejectsUnconfiguredProvider(t *testing.T) {
	// Google non configuré (audience vide) ; le vérificateur ne doit pas tenter
	// de découverte réseau et renvoyer ErrOAuthNotConfigured immédiatement.
	v := NewOIDCVerifier("apple-aud", "")
	if _, err := v.Verify(context.Background(), "google", "peu-importe"); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("google non configuré : err = %v, attendu ErrOAuthNotConfigured", err)
	}
	// Fournisseur totalement inconnu.
	if _, err := v.Verify(context.Background(), "github", "peu-importe"); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("fournisseur inconnu : err = %v, attendu ErrOAuthNotConfigured", err)
	}
}

func TestVerifierForUnconfigured(t *testing.T) {
	v := NewOIDCVerifier("", "")
	if _, err := v.verifierFor(context.Background(), "apple"); !errors.Is(err, ErrOAuthNotConfigured) {
		t.Fatalf("verifierFor sans configuration : err = %v, attendu ErrOAuthNotConfigured", err)
	}
}

func TestNewRefreshTokenIsOpaqueAndUnique(t *testing.T) {
	t1, err := NewRefreshToken()
	if err != nil {
		t.Fatalf("NewRefreshToken : %v", err)
	}
	t2, err := NewRefreshToken()
	if err != nil {
		t.Fatalf("NewRefreshToken : %v", err)
	}
	if t1 == t2 {
		t.Fatal("deux refresh tokens doivent être distincts")
	}
	// 32 octets encodés en base64url sans padding = 43 caractères.
	if len(t1) < 43 {
		t.Fatalf("token trop court (%d) : entropie insuffisante", len(t1))
	}
}

func TestHashRefreshTokenIsDeterministic(t *testing.T) {
	h1 := HashRefreshToken("abc")
	h2 := HashRefreshToken("abc")
	if !bytes.Equal(h1, h2) {
		t.Fatal("le hachage doit être déterministe (clé de recherche en base)")
	}
	if bytes.Equal(h1, HashRefreshToken("abd")) {
		t.Fatal("deux tokens différents ne doivent pas partager un hachage")
	}
	if len(h1) != 32 {
		t.Fatalf("SHA-256 attendu (32 octets), obtenu %d", len(h1))
	}
}
