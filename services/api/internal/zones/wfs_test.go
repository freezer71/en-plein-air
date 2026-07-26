package zones

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
)

// fausseCouche fabrique une FeatureCollection amont de n entités, numérotées
// à partir de first pour vérifier l'ordre de la pagination.
func fausseCouche(first, n int) []byte {
	features := make([]map[string]any, 0, n)
	for i := 0; i < n; i++ {
		features = append(features, map[string]any{
			"geometry": map[string]any{
				"type":        "MultiPolygon",
				"coordinates": [][][][2]float64{{{{6.8, 45.9}, {6.9, 45.9}, {6.9, 46.0}, {6.8, 45.9}}}},
			},
			"properties": map[string]any{
				"id_mnhn":   fmt.Sprintf("FR%07d", first+i),
				"nom_site":  fmt.Sprintf("Zone %d", first+i),
				"url_fiche": "https://inpn.mnhn.fr/espace/protege/FR0000001",
				"operateur": "OFB",
				"marin":     "F",
				"zone":      "Cœur",
			},
		})
	}
	body, _ := json.Marshal(map[string]any{"type": "FeatureCollection", "features": features})
	return body
}

func TestFetchLayerPagine(t *testing.T) {
	var starts []int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("TYPENAMES") != "patrinat_rnn:rnn" || q.Get("OUTPUTFORMAT") != "application/json" {
			t.Errorf("paramètres WFS inattendus : %s", r.URL.RawQuery)
		}
		start, _ := strconv.Atoi(q.Get("STARTINDEX"))
		starts = append(starts, start)
		// Première page pleine, seconde incomplète : la pagination s'arrête.
		if start == 0 {
			w.Write(fausseCouche(0, pageSize))
			return
		}
		w.Write(fausseCouche(start, 3))
	}))
	defer srv.Close()

	g := &Geoplateforme{BaseURL: srv.URL}
	features, err := g.FetchLayer(context.Background(), "patrinat_rnn:rnn")
	if err != nil {
		t.Fatalf("FetchLayer : %v", err)
	}
	if len(features) != pageSize+3 {
		t.Fatalf("%d entités, attendu %d", len(features), pageSize+3)
	}
	if len(starts) != 2 || starts[0] != 0 || starts[1] != pageSize {
		t.Fatalf("STARTINDEX reçus : %v", starts)
	}
	f := features[0]
	if f.IDMnhn != "FR0000000" || f.NomSite != "Zone 0" || f.Marin || f.ZonePN != "Cœur" {
		t.Fatalf("mapping amont incorrect : %+v", f)
	}
	if len(f.Geometry) == 0 {
		t.Fatal("géométrie brute absente")
	}
}

func TestFetchLayerIgnoreEntitesInexploitables(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"type":"FeatureCollection","features":[
			{"geometry":null,"properties":{"id_mnhn":"FR0000001","nom_site":"Sans géométrie"}},
			{"geometry":{"type":"Point","coordinates":[6.8,45.9]},"properties":{"id_mnhn":"","nom_site":"Sans identifiant"}},
			{"geometry":{"type":"MultiPolygon","coordinates":[[[[6.8,45.9],[6.9,45.9],[6.9,46.0],[6.8,45.9]]]]},
			 "properties":{"id_mnhn":"FR0000002","nom_site":"Valide","marin":"T"}}
		]}`))
	}))
	defer srv.Close()

	g := &Geoplateforme{BaseURL: srv.URL}
	features, err := g.FetchLayer(context.Background(), "patrinat_apb:apb")
	if err != nil {
		t.Fatalf("FetchLayer : %v", err)
	}
	if len(features) != 1 || features[0].IDMnhn != "FR0000002" || !features[0].Marin {
		t.Fatalf("filtrage inattendu : %+v", features)
	}
}

func TestFetchLayerStatutAmontEnErreur(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "boom", http.StatusBadGateway)
	}))
	defer srv.Close()

	g := &Geoplateforme{BaseURL: srv.URL}
	if _, err := g.FetchLayer(context.Background(), "patrinat_rnn:rnn"); err == nil {
		t.Fatal("une erreur amont doit remonter")
	}
}
