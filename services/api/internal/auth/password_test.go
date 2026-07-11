package auth

import (
	"strings"
	"testing"
)

func TestHashPasswordRoundtrip(t *testing.T) {
	hash, err := HashPassword("correct horse battery staple")
	if err != nil {
		t.Fatalf("HashPassword : %v", err)
	}
	ok, err := VerifyPassword("correct horse battery staple", hash)
	if err != nil {
		t.Fatalf("VerifyPassword : %v", err)
	}
	if !ok {
		t.Fatal("le bon mot de passe doit être accepté")
	}
}

func TestVerifyPasswordRejectsWrongPassword(t *testing.T) {
	hash, err := HashPassword("correct horse battery staple")
	if err != nil {
		t.Fatalf("HashPassword : %v", err)
	}
	ok, err := VerifyPassword("wrong password entirely", hash)
	if err != nil {
		t.Fatalf("VerifyPassword : %v", err)
	}
	if ok {
		t.Fatal("un mauvais mot de passe ne doit pas être accepté")
	}
}

func TestHashPasswordUsesUniqueSalt(t *testing.T) {
	h1, err := HashPassword("same password")
	if err != nil {
		t.Fatalf("HashPassword : %v", err)
	}
	h2, err := HashPassword("same password")
	if err != nil {
		t.Fatalf("HashPassword : %v", err)
	}
	if h1 == h2 {
		t.Fatal("deux hachages du même mot de passe doivent différer (sel aléatoire)")
	}
}

func TestHashPasswordEncodedFormat(t *testing.T) {
	hash, err := HashPassword("whatever")
	if err != nil {
		t.Fatalf("HashPassword : %v", err)
	}
	if !strings.HasPrefix(hash, "$argon2id$") {
		t.Fatalf("format PHC argon2id attendu, obtenu : %q", hash)
	}
}

func TestVerifyPasswordRejectsMalformedHash(t *testing.T) {
	if _, err := VerifyPassword("x", "pas-un-hash"); err == nil {
		t.Fatal("un hash malformé doit retourner une erreur")
	}
}
