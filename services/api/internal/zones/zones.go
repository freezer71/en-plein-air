// Package zones cartographie la légalité du bivouac : périmètres des espaces
// protégés français importés du WFS Géoplateforme (couches PatriNat/INPN),
// règles curées des parcs nationaux, couche carte servie par bbox et verdict
// calculé par sentier.
package zones

import "errors"

// Statut réglementaire d'une zone vis-à-vis du bivouac. Il n'existe volontai-
// rement pas de statut « autorisé » : hors zone connue, l'app affiche « pas
// d'interdiction nationale connue » — les arrêtés municipaux et préfectoraux
// n'ont aucune base nationale exploitable.
type Statut string

const (
	StatutInterdit   Statut = "interdit"
	StatutReglemente Statut = "reglemente"
	StatutInfo       Statut = "info"
)

// TypeZone identifie la famille d'espace protégé (colonne type en base).
type TypeZone string

const (
	TypePNCoeur    TypeZone = "pn_coeur"    // cœur de parc national
	TypePNAdhesion TypeZone = "pn_adhesion" // aire d'adhésion (information)
	TypeRNN        TypeZone = "rnn"         // réserve naturelle nationale
	TypeRNR        TypeZone = "rnr"         // réserve naturelle régionale
	TypeRNC        TypeZone = "rnc"         // réserve naturelle de Corse
	TypeRB         TypeZone = "rb"          // réserve biologique (ONF)
	TypeRNCFS      TypeZone = "rncfs"       // réserve nationale de chasse et de faune sauvage
	TypeAPB        TypeZone = "apb"         // arrêté de protection de biotope
)

// ErrTrailNotFound : slug inconnu, supprimé ou invisible pour ce lecteur.
var ErrTrailNotFound = errors.New("sentier introuvable")

// Zone est une zone réglementée croisant un sentier, telle que renvoyée par
// GET /v1/trails/{slug}/reglementation.
type Zone struct {
	ID            string   `json:"id"`
	Type          TypeZone `json:"type"`
	Statut        Statut   `json:"statut"`
	NomSite       string   `json:"nomSite"`
	Regle         string   `json:"regle"`
	URLOfficielle *string  `json:"urlOfficielle,omitempty"`
	URLFiche      *string  `json:"urlFiche,omitempty"`
}

// severite ordonne les statuts du plus au moins restrictif, pour le verdict
// et le tri des zones dans les réponses.
func severite(s Statut) int {
	switch s {
	case StatutInterdit:
		return 0
	case StatutReglemente:
		return 1
	default:
		return 2
	}
}

// Verdict résume un ensemble de zones par leur statut le plus restrictif ;
// « aucune » si le sentier ne croise aucune zone connue.
func Verdict(zones []Zone) string {
	verdict, best := "aucune", severite(StatutInfo)+1
	for _, z := range zones {
		if s := severite(z.Statut); s < best {
			best, verdict = s, string(z.Statut)
		}
	}
	return verdict
}
