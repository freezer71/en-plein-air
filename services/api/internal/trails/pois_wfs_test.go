package trails

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
)

// hydroFixture fabrique une FeatureCollection amont de la couche
// detail_hydrographique : natures retenues (Fontaine, Source, Source captée —
// cette dernière en 3D et sans toponyme) et natures à écarter (Cascade,
// Marais).
func hydroFixture() []byte {
	features := []map[string]any{
		{
			"geometry":   map[string]any{"type": "Point", "coordinates": []float64{6.90, 47.98}},
			"properties": map[string]any{"nature": "Fontaine", "toponyme": "Fontaine du Try"},
		},
		{
			"geometry":   map[string]any{"type": "Point", "coordinates": []float64{6.91, 47.985}},
			"properties": map[string]any{"nature": "Source", "toponyme": "Source du Bois"},
		},
		{
			// Coordonnée 3D (avec altitude) et toponyme absent : les deux
			// doivent être tolérés sans erreur.
			"geometry":   map[string]any{"type": "Point", "coordinates": []float64{6.95, 47.99, 540.2}},
			"properties": map[string]any{"nature": "Source captée", "toponyme": nil},
		},
		{
			"geometry":   map[string]any{"type": "Point", "coordinates": []float64{6.80, 47.90}},
			"properties": map[string]any{"nature": "Cascade", "toponyme": "Cascade du Ray"},
		},
		{
			"geometry":   map[string]any{"type": "Point", "coordinates": []float64{6.85, 47.95}},
			"properties": map[string]any{"nature": "Marais", "toponyme": "Marais Untel"},
		},
	}
	body, _ := json.Marshal(map[string]any{"type": "FeatureCollection", "features": features})
	return body
}

// campFixture fabrique une FeatureCollection amont de la couche
// zone_d_activite_ou_d_interet : un camping (MultiPolygon) à retenir et une
// zone de sport à écarter (filtre applicatif sur la nature).
func campFixture() []byte {
	features := []map[string]any{
		{
			"geometry": map[string]any{
				"type": "MultiPolygon",
				"coordinates": [][][][2]float64{{{
					{6.80, 45.90}, {6.90, 45.90}, {6.90, 46.00}, {6.80, 46.00}, {6.80, 45.90},
				}}},
			},
			"properties": map[string]any{"nature": "Camping", "toponyme": "Camping du Lac"},
		},
		{
			"geometry": map[string]any{
				"type":        "Polygon",
				"coordinates": [][][2]float64{{{6.5, 45.5}, {6.6, 45.5}, {6.6, 45.6}, {6.5, 45.5}}},
			},
			"properties": map[string]any{"nature": "Sport", "toponyme": "Terrain de sport"},
		},
	}
	body, _ := json.Marshal(map[string]any{"type": "FeatureCollection", "features": features})
	return body
}

func TestGeoplateformePoisFetchesWaterAndCamp(t *testing.T) {
	var bboxHydro, bboxActivite string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("OUTPUTFORMAT") != "application/json" || q.Get("SERVICE") != "WFS" {
			t.Errorf("paramètres WFS inattendus : %s", r.URL.RawQuery)
		}
		if q.Get("SRSNAME") != "EPSG:4326" {
			t.Errorf("SRSNAME = %q, attendu EPSG:4326 (sans lui, un changement du CRS de sortie "+
				"par défaut de la couche décale silencieusement toutes les coordonnées)", q.Get("SRSNAME"))
		}
		switch q.Get("TYPENAMES") {
		case "BDTOPO_V3:detail_hydrographique":
			bboxHydro = q.Get("BBOX")
			w.Write(hydroFixture())
		case "BDTOPO_V3:zone_d_activite_ou_d_interet":
			bboxActivite = q.Get("BBOX")
			w.Write(campFixture())
		default:
			t.Errorf("TYPENAMES inattendu : %s", q.Get("TYPENAMES"))
		}
	}))
	defer srv.Close()

	f := &GeoplateformePois{BaseURL: srv.URL}
	pois, err := f.Pois(context.Background(), 45.9, 6.8, 46.0, 6.95)
	if err != nil {
		t.Fatalf("Pois : %v", err)
	}

	// BBOX en lat,lng imposé par le CRS URN — pas l'ordre GeoJSON habituel.
	const wantBBOX = "45.900000,6.800000,46.000000,6.950000,urn:ogc:def:crs:EPSG::4326"
	if bboxHydro != wantBBOX {
		t.Fatalf("BBOX hydro = %q, attendu %q", bboxHydro, wantBBOX)
	}
	if bboxActivite != wantBBOX {
		t.Fatalf("BBOX activité = %q, attendu %q", bboxActivite, wantBBOX)
	}

	var water, camp []RawPoi
	for _, p := range pois {
		switch p.Kind {
		case "water":
			water = append(water, p)
		case "camp":
			camp = append(camp, p)
		default:
			t.Fatalf("kind inattendu : %+v", p)
		}
	}

	if len(water) != 3 {
		t.Fatalf("water = %d, attendu 3 (Cascade et Marais écartés) : %+v", len(water), water)
	}
	byNature := map[string]RawPoi{}
	for _, p := range water {
		byNature[p.Nature] = p
	}
	if len(byNature) != 3 {
		t.Fatalf("natures water inattendues : %+v", water)
	}
	if fontaine := byNature["fountain"]; fontaine.Name != "Fontaine du Try" {
		t.Fatalf("fontaine inattendue : %+v", fontaine)
	}
	if source := byNature["spring"]; source.Name != "Source du Bois" {
		t.Fatalf("source inattendue : %+v", source)
	}
	captee, ok := byNature["capturedSpring"]
	if !ok {
		t.Fatalf("source captée absente : %+v", water)
	}
	if captee.Name != "" {
		t.Fatalf("toponyme null doit donner Name vide, obtenu %q", captee.Name)
	}
	// La coordonnée 3D [6.95, 47.99, 540.2] doit être lue sans erreur, avec
	// l'altitude silencieusement ignorée par encoding/json.
	if captee.Lat != 47.99 || captee.Lng != 6.95 {
		t.Fatalf("position source captée = (%v, %v), attendu (47.99, 6.95)", captee.Lat, captee.Lng)
	}

	if len(camp) != 1 {
		t.Fatalf("camp = %d, attendu 1 (Sport écarté) : %+v", len(camp), camp)
	}
	if camp[0].Name != "Camping du Lac" {
		t.Fatalf("nom du camping inattendu : %+v", camp[0])
	}
	// Centre de l'enveloppe du rectangle (6.80,45.90)-(6.90,46.00).
	if camp[0].Lat != 45.95 || camp[0].Lng != 6.85 {
		t.Fatalf("position camping = (%v, %v), attendu (45.95, 6.85)", camp[0].Lat, camp[0].Lng)
	}
}

// fausseCoucheHydro fabrique une FeatureCollection amont de n points d'eau
// (nature « Fontaine », toujours retenue), numérotés à partir de first pour
// vérifier l'ordre de la pagination.
func fausseCoucheHydro(first, n int) []byte {
	features := make([]map[string]any, 0, n)
	for i := 0; i < n; i++ {
		features = append(features, map[string]any{
			"geometry": map[string]any{"type": "Point", "coordinates": []float64{6.9, 45.9}},
			"properties": map[string]any{
				"nature":   "Fontaine",
				"toponyme": fmt.Sprintf("Fontaine %d", first+i),
			},
		})
	}
	body, _ := json.Marshal(map[string]any{"type": "FeatureCollection", "features": features})
	return body
}

// emptyFeatureCollection simule une couche zone d'activité sans camping,
// pour isoler la pagination de la couche hydrographique dans ce test.
func emptyFeatureCollection() []byte {
	body, _ := json.Marshal(map[string]any{"type": "FeatureCollection", "features": []map[string]any{}})
	return body
}

// TestGeoplateformePoisPagineCoucheHydro calque le test de pagination de
// zones/wfs_test.go (TestFetchLayerPagine) : une première page pleine
// (poisWFSPageSize entités, la constante réelle) puis une seconde incomplète,
// pour vérifier que fetchWFSLayer boucle bien sur STARTINDEX et s'arrête à la
// première page incomplète, en agrégeant toutes les pages.
func TestGeoplateformePoisPagineCoucheHydro(t *testing.T) {
	var starts []int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		switch q.Get("TYPENAMES") {
		case "BDTOPO_V3:detail_hydrographique":
			start, _ := strconv.Atoi(q.Get("STARTINDEX"))
			starts = append(starts, start)
			// Première page pleine, seconde incomplète : la pagination s'arrête.
			if start == 0 {
				w.Write(fausseCoucheHydro(0, poisWFSPageSize))
				return
			}
			w.Write(fausseCoucheHydro(start, 3))
		case "BDTOPO_V3:zone_d_activite_ou_d_interet":
			w.Write(emptyFeatureCollection())
		default:
			t.Errorf("TYPENAMES inattendu : %s", q.Get("TYPENAMES"))
		}
	}))
	defer srv.Close()

	f := &GeoplateformePois{BaseURL: srv.URL}
	pois, err := f.Pois(context.Background(), 45.9, 6.8, 46.0, 6.95)
	if err != nil {
		t.Fatalf("Pois : %v", err)
	}

	if len(starts) != 2 || starts[0] != 0 || starts[1] != poisWFSPageSize {
		t.Fatalf("STARTINDEX reçus : %v", starts)
	}

	water := 0
	for _, p := range pois {
		if p.Kind == "water" {
			water++
		}
	}
	if water != poisWFSPageSize+3 {
		t.Fatalf("water = %d, attendu %d (page pleine + page de 3)", water, poisWFSPageSize+3)
	}
}

func TestGeoplateformePoisErreurAmont(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	defer srv.Close()

	f := &GeoplateformePois{BaseURL: srv.URL}
	if _, err := f.Pois(context.Background(), 45.9, 6.8, 46.0, 6.95); err == nil {
		t.Fatal("une erreur amont doit remonter")
	}
}

func TestEnvelopeCenter(t *testing.T) {
	pts := [][2]float64{{6.80, 45.90}, {6.90, 45.90}, {6.90, 46.00}, {6.80, 46.00}}
	lat, lng := envelopeCenter(pts)
	if lat != 45.95 || lng != 6.85 {
		t.Fatalf("centre = (%v, %v), attendu (45.95, 6.85)", lat, lng)
	}
}
