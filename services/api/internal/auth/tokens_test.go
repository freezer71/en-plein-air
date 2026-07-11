package auth

import (
	"bytes"
	"testing"
	"time"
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
