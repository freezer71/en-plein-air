// Package importer : pipeline d'import du catalogue France depuis OSM.
// Découpe les grands massifs en tuiles Overpass, filtre les relations,
// enrichit (altimétrie IGN, bivouacs, POI) et écrit dans le catalogue.
package importer

import (
	"fmt"
	"math"
	"strings"
)

// BBox est une emprise géographique (degrés WGS84).
type BBox struct {
	MinLat, MinLng, MaxLat, MaxLng float64
}

// Massif est une zone d'import déclarée en dur — extensible en ajoutant
// une entrée (les recouvrements entre massifs sont dédoublonnés par id
// de relation au moment de l'import).
type Massif struct {
	Key  string // identifiant CLI (kebab-case)
	Name string
	Box  BBox
}

// Massifs : les six grands massifs de la V1. Emprises volontairement
// larges (les tuiles vides coûtent une requête Overpass quasi gratuite).
var Massifs = []Massif{
	{Key: "alpes", Name: "Alpes", Box: BBox{43.7, 5.0, 46.5, 7.75}},
	{Key: "pyrenees", Name: "Pyrénées", Box: BBox{42.2, -1.9, 43.4, 3.25}},
	{Key: "corse", Name: "Corse", Box: BBox{41.3, 8.5, 43.05, 9.6}},
	{Key: "massif-central", Name: "Massif central", Box: BBox{43.9, 1.7, 46.0, 4.6}},
	{Key: "vosges", Name: "Vosges", Box: BBox{47.7, 6.5, 48.7, 7.5}},
	{Key: "jura", Name: "Jura", Box: BBox{45.8, 5.3, 47.5, 7.05}},
}

// ParseMassifs résout une liste CSV de clés ("alpes,jura") ; vide = tous.
func ParseMassifs(csv string) ([]Massif, error) {
	if strings.TrimSpace(csv) == "" {
		return Massifs, nil
	}
	valides := make([]string, len(Massifs))
	for i, m := range Massifs {
		valides[i] = m.Key
	}
	var out []Massif
	for _, k := range strings.Split(csv, ",") {
		k = strings.TrimSpace(k)
		found := false
		for _, m := range Massifs {
			if m.Key == k {
				out = append(out, m)
				found = true
				break
			}
		}
		if !found {
			return nil, fmt.Errorf("massif inconnu %q (valides : %s)", k, strings.Join(valides, ", "))
		}
	}
	return out, nil
}

// AlignedTiles couvre b de tuiles carrées de step degrés, alignées sur la
// grille mondiale (coins multiples de step) : deux emprises voisines
// partagent ainsi leurs tuiles, donc leurs entrées de cache.
func AlignedTiles(b BBox, step float64) []BBox {
	var tiles []BBox
	for lat := math.Floor(b.MinLat/step) * step; lat < b.MaxLat; lat += step {
		for lng := math.Floor(b.MinLng/step) * step; lng < b.MaxLng; lng += step {
			tiles = append(tiles, BBox{lat, lng, lat + step, lng + step})
		}
	}
	return tiles
}
