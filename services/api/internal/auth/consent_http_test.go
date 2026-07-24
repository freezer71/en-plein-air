package auth

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"
)

// newConsentTestRouter monte l'API d'auth sur un store en mémoire, dont on peut
// inspecter les preuves de consentement.
func newConsentTestRouter() (http.Handler, *fakeStore) {
	svc, store, _ := newTestService()
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(svc).Mount(r)
	})
	return r, store
}

// TestRegisterAcceptsBodyWithoutTerms verrouille la rétro-compatibilité : les
// builds mobiles déjà distribués envoient un corps d'inscription SANS
// termsAccepted. Le serveur doit continuer à les accepter (202) — un 400 ici
// casserait l'inscription dans les versions en cours de review chez Apple.
func TestRegisterAcceptsBodyWithoutTerms(t *testing.T) {
	h, store := newConsentTestRouter()

	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/register",
		`{"email":"ancienne-app@example.org","password":"un mot de passe solide"}`, "")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("inscription sans termsAccepted : code = %d, attendu 202 : %v", rec.Code, body)
	}
	userID, taken := store.emails["ancienne-app@example.org"]
	if !taken {
		t.Fatal("le compte doit être créé malgré l'absence de termsAccepted")
	}
	if v := store.consents[userID]; v != "" {
		t.Fatalf("consentement enregistré = %q, attendu aucun", v)
	}
}

// TestRegisterRecordsAcceptedTerms : quand le client envoie l'acceptation, la
// preuve est enregistrée avec la version courante des CGU.
func TestRegisterRecordsAcceptedTerms(t *testing.T) {
	h, store := newConsentTestRouter()

	rec, body := doJSON(t, h, http.MethodPost, "/v1/auth/register",
		`{"email":"nouvelle-app@example.org","password":"un mot de passe solide","termsAccepted":true}`, "")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("inscription : code = %d, attendu 202 : %v", rec.Code, body)
	}
	if got := store.consents[store.emails["nouvelle-app@example.org"]]; got != TermsVersion {
		t.Fatalf("consentement = %q, attendu %q", got, TermsVersion)
	}
}
