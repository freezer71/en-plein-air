package importer

import "testing"

func TestIsHumanName(t *testing.T) {
	oui := []string{"Col de Tricot", "GR 20", "Tour des Fiz", "Sentier des Gardes"}
	non := []string{
		"", "ab", "12345",
		"r450-le-hohneck-1363m-et-six-lacs-vosgiens", // nom-slug d'un export
		"tour-des-fiz-variante-nord",                 // idem
	}
	for _, n := range oui {
		if !IsHumanName(n) {
			t.Errorf("IsHumanName(%q) = false, attendu true", n)
		}
	}
	for _, n := range non {
		if IsHumanName(n) {
			t.Errorf("IsHumanName(%q) = true, attendu false", n)
		}
	}
}

func TestCleanRef(t *testing.T) {
	cases := map[string]string{
		"GR 20": "GR 20", "GR5": "GR5", "GRP": "GRP", "HRP": "HRP",
		"TMB": "TMB", "GTJ": "GTJ", "PR6": "PR6", "GR 654": "GR 654",
		// Refs techniques de réseau local : masquées.
		"RW10": "", "RW 7": "", "T12": "", "E5": "", "": "",
		"Sentier balcon sud": "",
	}
	for in, want := range cases {
		if got := CleanRef(in); got != want {
			t.Errorf("CleanRef(%q) = %q, attendu %q", in, got, want)
		}
	}
}

func TestPlausibleAscent(t *testing.T) {
	if !PlausibleAscent(10_000, 1_500) { // 150 m/km : raide mais réel
		t.Error("10 km / +1500 m devrait être vraisemblable")
	}
	if PlausibleAscent(5_000, 2_000) { // 400 m/km : artefact
		t.Error("5 km / +2000 m devrait être rejeté")
	}
	if PlausibleAscent(0, 100) {
		t.Error("longueur nulle : rejet attendu")
	}
}

func TestSlugify(t *testing.T) {
	if got := Slugify("Col de Balme — l'Aiguillette", 42); got != "col-de-balme-l-aiguillette-42" {
		t.Errorf("Slugify = %q", got)
	}
}
