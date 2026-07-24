package auth

import (
	"context"
	"testing"
)

// consentVersions lit les preuves de consentement d'un compte.
func consentVersions(t *testing.T, store *PgStore, userID, kind string) []string {
	t.Helper()
	rows, err := store.pool.Query(context.Background(),
		`SELECT version FROM consents WHERE user_id = $1 AND kind = $2`, userID, kind)
	if err != nil {
		t.Fatalf("lecture des consentements : %v", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			t.Fatalf("scan : %v", err)
		}
		out = append(out, v)
	}
	return out
}

// TestCreateUserRecordsConsent : l'acceptation des CGU est enregistrée avec la
// version du texte, dans la même transaction que la création du compte.
func TestCreateUserRecordsConsent(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()

	u, err := store.CreateUserWithPassword(ctx, "marie@example.org", "hash", "Marie", TermsVersion)
	if err != nil {
		t.Fatalf("CreateUserWithPassword : %v", err)
	}
	got := consentVersions(t, store, u.ID, ConsentTerms)
	if len(got) != 1 || got[0] != TermsVersion {
		t.Fatalf("consentements = %v, attendu [%s]", got, TermsVersion)
	}
}

// TestCreateUserWithoutConsentStaysCompatible : sans version de consentement,
// le compte est créé sans preuve — c'est le cas des clients antérieurs à la
// case à cocher (builds déjà soumis à Apple), qui ne doivent pas casser.
func TestCreateUserWithoutConsentStaysCompatible(t *testing.T) {
	store := newTestPgStore(t)
	ctx := context.Background()

	u, err := store.CreateUserWithPassword(ctx, "paul@example.org", "hash", "Paul", "")
	if err != nil {
		t.Fatalf("CreateUserWithPassword : %v", err)
	}
	if got := consentVersions(t, store, u.ID, ConsentTerms); len(got) != 0 {
		t.Fatalf("consentements = %v, attendu aucun", got)
	}
}
