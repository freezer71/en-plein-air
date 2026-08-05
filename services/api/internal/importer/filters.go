package importer

import (
	"fmt"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Bornes du catalogue : randos à la journée et étapes/sections de GR.
const (
	MinLengthM = 3_000
	MaxLengthM = 80_000
	// Au-delà de 250 m de D+ par km en moyenne : donnée corrompue
	// (bruit GPS, tracé aberrant), pas un sentier praticable.
	MaxAscentMPerKm = 250.0
)

// slugLikeRe : trois segments minuscules ou plus séparés par des tirets —
// un identifiant d'export, pas un nom («r450-le-hohneck-1363m-…»).
var slugLikeRe = regexp.MustCompile(`^[a-z0-9]+(?:[-_][a-z0-9]+){2,}$`)

// IsHumanName écarte les noms qui ne sont pas présentables dans l'UI.
func IsHumanName(name string) bool {
	name = strings.TrimSpace(name)
	if utf8.RuneCountInString(name) < 3 {
		return false
	}
	hasLetter := false
	for _, r := range name {
		if unicode.IsLetter(r) {
			hasLetter = true
			break
		}
	}
	return hasLetter && !slugLikeRe.MatchString(name)
}

// refRe : seuls les codes d'itinéraires connus des randonneurs sont
// affichables (GR 20, GRP, HRP, TMB, GTJ…). Les refs techniques de réseau
// («RW10», «T12», «E5») n'apportent rien en UI.
var refRe = regexp.MustCompile(`^(?i:GR|GRP|PR|HRP|TMB|GT[A-Za-z]{0,3})[ -]?\d{0,3}[A-Za-z]?$`)

// CleanRef renvoie la ref si elle est affichable, sinon "".
func CleanRef(ref string) string {
	ref = strings.TrimSpace(ref)
	if refRe.MatchString(ref) {
		return ref
	}
	return ""
}

// PlausibleAscent borne le dénivelé moyen — garde-fou contre les données
// corrompues, pas une cotation.
func PlausibleAscent(lengthM, ascentM float64) bool {
	if lengthM <= 0 {
		return false
	}
	return ascentM/(lengthM/1000) <= MaxAscentMPerKm
}

var slugRe = regexp.MustCompile(`[^a-z0-9]+`)

// Slugify dérive un slug unique du nom et de l'id de relation OSM.
func Slugify(name string, id int64) string {
	s := strings.ToLower(name)
	replacer := strings.NewReplacer(
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"à", "a", "â", "a", "ô", "o", "î", "i", "ï", "i",
		"û", "u", "ù", "u", "ü", "u", "ç", "c", "'", "-",
	)
	s = replacer.Replace(s)
	s = strings.Trim(slugRe.ReplaceAllString(s, "-"), "-")
	return fmt.Sprintf("%s-%d", s, id)
}
