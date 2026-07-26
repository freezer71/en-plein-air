package zones

import "strings"

// Regle est la règle bivouac applicable à une zone : statut, résumé affiché
// tel quel dans les apps, et lien vers le règlement officiel quand il existe.
type Regle struct {
	Statut Statut
	Resume string
	URL    string // règlement officiel (vide si inconnu)
}

// parcNational porte la curation manuelle d'un parc : chaque parc a sa propre
// réglementation du bivouac dans le cœur (décret + arrêtés), impossible à
// déduire des données PatriNat. Résumés et URL relevés sur les sites
// officiels des parcs le 25 juillet 2026 — à rafraîchir si un parc change
// ses tolérances (rare, mais ça arrive).
type parcNational struct {
	Nom         string // repli d'appariement si les identifiants INPN changent
	IDCoeur     string // id_mnhn du cœur (couche patrinat_pn, zone « Cœur »)
	IDAdhesion  string // id_mnhn de l'aire d'adhésion (zone « Adhesion »)
	RegleCoeur  Regle
	URLOfficiel string
}

var parcsNationaux = []parcNational{
	{
		Nom: "Vanoise", IDCoeur: "FR3300001", IDAdhesion: "FR3400001",
		URLOfficiel: "https://www.vanoise-parcnational.fr/fr/parc-national-de-la-vanoise/la-reglementation-du-coeur",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit dans le cœur ; " +
			"bivouac toléré uniquement aux abords de certains refuges, sur réservation auprès du gardien."},
	},
	{
		Nom: "Port-Cros", IDCoeur: "FR3300002", IDAdhesion: "FR3400002",
		URLOfficiel: "https://www.portcros-parcnational.fr/fr/le-parc-national-de-port-cros/la-reglementation/reglementation-terre",
		RegleCoeur: Regle{Statut: StatutInterdit, Resume: "Bivouac et camping strictement interdits " +
			"dans le cœur (îles de Port-Cros et de Porquerolles)."},
	},
	{
		Nom: "Pyrénées", IDCoeur: "FR3300003", IDAdhesion: "FR3400003",
		URLOfficiel: "https://www.pyrenees-parcnational.fr/fr/le-parc-national-des-pyrenees/la-reglementation-du-parc-national-des-pyrenees",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit ; bivouac toléré de " +
			"19 h à 9 h, à plus d'une heure de marche des accès routiers."},
	},
	{
		Nom: "Cévennes", IDCoeur: "FR3300004", IDAdhesion: "FR3400004",
		URLOfficiel: "https://www.cevennes-parcnational.fr/fr/le-parc-national-des-cevennes/la-reglementation-du-coeur",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit ; bivouac toléré de " +
			"19 h à 9 h pour les randonneurs itinérants, le long des grands itinéraires balisés ou " +
			"sur les aires désignées."},
	},
	{
		Nom: "Ecrins", IDCoeur: "FR3300005", IDAdhesion: "FR3400005",
		URLOfficiel: "https://www.ecrins-parcnational.fr/reglementation",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit ; bivouac toléré de " +
			"19 h à 9 h, à plus d'une heure de marche des accès routiers ou des limites du cœur."},
	},
	{
		Nom: "Mercantour", IDCoeur: "FR3300006", IDAdhesion: "FR3400006",
		URLOfficiel: "https://www.mercantour-parcnational.fr/fr/le-parc-national-du-mercantour/la-reglementation",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit ; bivouac toléré de " +
			"19 h à 9 h, à plus d'une heure de marche de tout accès routier."},
	},
	{
		Nom: "Guadeloupe", IDCoeur: "FR3300007", IDAdhesion: "FR3400007",
		URLOfficiel: "https://www.guadeloupe-parcnational.fr/fr/le-parc-national-de-la-guadeloupe/reglementation-en-coeur-de-parc-national",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit dans le cœur ; " +
			"bivouac strictement encadré — renseignez-vous auprès du parc avant de partir."},
	},
	{
		Nom: "Guyane (Parc Amazonien)", IDCoeur: "FR3300008", IDAdhesion: "FR3400008",
		URLOfficiel: "https://www.parc-amazonien-guyane.fr/fr/le-parc-amazonien-de-guyane/reglementation-en-zone-de-coeur",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Accès et campement réglementés dans " +
			"le cœur ; bivouac lié aux carbets et itinéraires autorisés — renseignez-vous auprès du parc."},
	},
	{
		Nom: "Réunion", IDCoeur: "FR3300009", IDAdhesion: "FR3400009",
		URLOfficiel: "https://www.reunion-parcnational.fr/fr/le-parc-national-de-la-reunion/reglementation/bivouac-en-coeur-de-parc-national",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit ; bivouac toléré une " +
			"nuit (tente montée avant le coucher du soleil, démontée dans la matinée), interdit dans " +
			"certains secteurs du cœur."},
	},
	{
		Nom: "Calanques", IDCoeur: "FR3300010", IDAdhesion: "FR3400010",
		URLOfficiel: "https://www.calanques-parcnational.fr/fr/reglementations-terre-calanques-de-marseille-cassis-la-ciotat-iles-frioul",
		RegleCoeur: Regle{Statut: StatutInterdit, Resume: "Bivouac et camping strictement interdits " +
			"dans le cœur, toute l'année."},
	},
	{
		Nom: "Forêts", IDCoeur: "FR3300011", IDAdhesion: "FR3400011",
		URLOfficiel: "https://www.forets-parcnational.fr/fr/parc-national-de-forets/la-reglementation-du-coeur",
		RegleCoeur: Regle{Statut: StatutReglemente, Resume: "Camping interdit ; bivouac toléré à " +
			"proximité des sentiers, sous petite tente, environ une heure avant le coucher jusqu'à " +
			"une heure après le lever du soleil."},
	},
}

// Défauts par famille de zone, quand aucune curation ne s'applique. Les
// réserves partagent une présomption d'interdiction (c'est la règle dans
// l'immense majorité des décrets) ; l'APB est trop hétérogène pour trancher.
const (
	resumeReserve = "Bivouac et camping interdits sauf exception prévue par le décret ou le " +
		"plan de gestion de la réserve — consultez la fiche INPN."
	resumeAPB = "Zone protégée par arrêté de protection de biotope : le bivouac peut y être " +
		"restreint ou interdit — vérifiez l'arrêté sur la fiche INPN."
	resumeAdhesion = "Aire d'adhésion du parc national : le bivouac relève de la réglementation " +
		"générale — renseignez-vous en mairie ou auprès du parc."
	// Défaut conservateur d'un cœur non apparié à la curation (nouveau parc,
	// identifiants INPN changés…) : interdit tant qu'un humain n'a pas statué.
	resumeCoeurInconnu = "Cœur de parc national : bivouac et camping interdits ou strictement " +
		"réglementés — consultez le règlement du parc avant de partir."
)

// RegleFor retourne la règle applicable à une zone. Le booléen ne vaut false
// que pour un cœur ou une aire d'adhésion de parc national resté sans
// correspondance dans la curation — l'import s'en sert pour alerter.
func RegleFor(t TypeZone, idMnhn, nomSite string) (Regle, bool) {
	switch t {
	case TypePNCoeur:
		if p := chercheParc(idMnhn, nomSite); p != nil {
			r := p.RegleCoeur
			r.URL = p.URLOfficiel
			return r, true
		}
		return Regle{Statut: StatutInterdit, Resume: resumeCoeurInconnu}, false
	case TypePNAdhesion:
		r := Regle{Statut: StatutInfo, Resume: resumeAdhesion}
		if p := chercheParc(idMnhn, nomSite); p != nil {
			r.URL = p.URLOfficiel
			return r, true
		}
		return r, false
	case TypeAPB:
		return Regle{Statut: StatutReglemente, Resume: resumeAPB}, true
	default: // rnn, rnr, rnc, rb, rncfs
		return Regle{Statut: StatutInterdit, Resume: resumeReserve}, true
	}
}

func chercheParc(idMnhn, nomSite string) *parcNational {
	for i := range parcsNationaux {
		if parcsNationaux[i].IDCoeur == idMnhn || parcsNationaux[i].IDAdhesion == idMnhn {
			return &parcsNationaux[i]
		}
	}
	// Repli : « Ecrins [Aire D'Adhésion] » contient « ecrins ».
	nom := normaliseNom(nomSite)
	for i := range parcsNationaux {
		if strings.Contains(nom, normaliseNom(parcsNationaux[i].Nom)) {
			return &parcsNationaux[i]
		}
	}
	return nil
}

// normaliseNom aplatit accents et casse pour l'appariement par nom. Table
// volontairement limitée aux caractères des noms de parcs — pas besoin
// d'unicode/norm pour onze entrées.
func normaliseNom(s string) string {
	s = strings.ToLower(s)
	repl := strings.NewReplacer(
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"à", "a", "â", "a", "î", "i", "ï", "i",
		"ô", "o", "û", "u", "ù", "u", "ç", "c", "œ", "oe",
	)
	return repl.Replace(s)
}
