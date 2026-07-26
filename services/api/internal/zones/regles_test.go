package zones

import "testing"

func TestVerdictPlusRestrictif(t *testing.T) {
	cases := []struct {
		nom   string
		zones []Zone
		want  string
	}{
		{"aucune zone", nil, "aucune"},
		{"info seule", []Zone{{Statut: StatutInfo}}, "info"},
		{"reglemente bat info", []Zone{{Statut: StatutInfo}, {Statut: StatutReglemente}}, "reglemente"},
		{"interdit bat tout", []Zone{{Statut: StatutReglemente}, {Statut: StatutInterdit}, {Statut: StatutInfo}}, "interdit"},
	}
	for _, c := range cases {
		if got := Verdict(c.zones); got != c.want {
			t.Errorf("%s : verdict = %q, attendu %q", c.nom, got, c.want)
		}
	}
}

func TestRegleForCoeurCure(t *testing.T) {
	r, ok := RegleFor(TypePNCoeur, "FR3300010", "Calanques")
	if !ok {
		t.Fatal("Calanques devrait être apparié par id_mnhn")
	}
	if r.Statut != StatutInterdit || r.URL == "" {
		t.Fatalf("règle Calanques inattendue : %+v", r)
	}

	r, ok = RegleFor(TypePNCoeur, "FR3300005", "Ecrins")
	if !ok || r.Statut != StatutReglemente {
		t.Fatalf("règle Écrins inattendue : %+v (ok=%v)", r, ok)
	}
}

func TestRegleForAdhesionParNom(t *testing.T) {
	// Identifiant inconnu : le repli par nom doit apparier malgré le suffixe
	// et les accents (« Écrins » curé « Ecrins » chez PatriNat).
	r, ok := RegleFor(TypePNAdhesion, "FRXXXXXXX", "Écrins [Aire D'Adhésion]")
	if !ok {
		t.Fatal("l'aire d'adhésion des Écrins devrait être appariée par nom")
	}
	if r.Statut != StatutInfo || r.URL == "" {
		t.Fatalf("règle adhésion inattendue : %+v", r)
	}
}

func TestRegleForCoeurInconnuConservateur(t *testing.T) {
	r, ok := RegleFor(TypePNCoeur, "FR9999999", "Parc national du Futur")
	if ok {
		t.Fatal("un cœur inconnu ne doit pas passer pour apparié")
	}
	if r.Statut != StatutInterdit {
		t.Fatalf("défaut d'un cœur inconnu = %q, attendu interdit", r.Statut)
	}
}

func TestRegleForDefautsParType(t *testing.T) {
	cases := []struct {
		t    TypeZone
		want Statut
	}{
		{TypeRNN, StatutInterdit},
		{TypeRNR, StatutInterdit},
		{TypeRNC, StatutInterdit},
		{TypeRB, StatutInterdit},
		{TypeRNCFS, StatutInterdit},
		{TypeAPB, StatutReglemente},
	}
	for _, c := range cases {
		r, ok := RegleFor(c.t, "FR0000000", "Zone quelconque")
		if !ok {
			t.Errorf("%s : les défauts par type sont toujours appariés", c.t)
		}
		if r.Statut != c.want {
			t.Errorf("%s : statut = %q, attendu %q", c.t, r.Statut, c.want)
		}
		if r.Resume == "" {
			t.Errorf("%s : résumé vide", c.t)
		}
	}
}

func TestCurationComplete(t *testing.T) {
	// Onze parcs, tous avec cœur, adhésion, résumé et URL : un trou ici est
	// une régression de curation, pas un choix.
	if len(parcsNationaux) != 11 {
		t.Fatalf("%d parcs curés, attendu 11", len(parcsNationaux))
	}
	for _, p := range parcsNationaux {
		if p.IDCoeur == "" || p.IDAdhesion == "" || p.URLOfficiel == "" ||
			p.RegleCoeur.Resume == "" || p.RegleCoeur.Statut == "" {
			t.Errorf("curation incomplète pour %q : %+v", p.Nom, p)
		}
	}
}
