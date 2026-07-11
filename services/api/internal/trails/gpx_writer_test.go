package trails

import (
	"encoding/json"
	"math"
	"strings"
	"testing"

	"enpleinair/api/internal/seed"
)

// Le profil est construit avec les mêmes distances haversine que la
// géométrie, comme le fait le pipeline d'import en production.
func testDetail() Detail {
	p1 := seed.Point{Lat: 45.92, Lng: 6.87}
	p2 := seed.Point{Lat: 45.925, Lng: 6.88}
	p3 := seed.Point{Lat: 45.93, Lng: 6.89}
	d1 := seed.HaversineM(p1, p2)
	d2 := d1 + seed.HaversineM(p2, p3)

	d := Detail{
		GeometryGeoJSON: json.RawMessage(
			`{"type":"MultiLineString","coordinates":[[[6.87,45.92],[6.88,45.925],[6.89,45.93]]]}`),
		ElevationProfile: [][2]float64{{0, 1000}, {d1, 1200}, {d2, 1000}},
	}
	d.Name = "Balcon de Chamonix"
	d.Slug = "balcon-de-chamonix-101"
	return d
}

func TestWriteGPXRoundTrip(t *testing.T) {
	data, err := WriteGPX(testDetail())
	if err != nil {
		t.Fatalf("WriteGPX : %v", err)
	}

	// Le GPX produit doit être relisible par notre propre parseur.
	points, elevations, err := ParseGPX(data)
	if err != nil {
		t.Fatalf("ParseGPX sur notre sortie : %v", err)
	}
	if len(points) != 3 {
		t.Fatalf("points = %d, attendu 3", len(points))
	}
	if points[0].Lat != 45.92 || points[0].Lng != 6.87 {
		t.Fatalf("premier point = %+v", points[0])
	}
	if elevations == nil {
		t.Fatal("altitudes absentes : le profil doit alimenter les <ele>")
	}
	// Les points du tracé tombent sur les nœuds du profil : altitudes exactes.
	for i, want := range []float64{1000, 1200, 1000} {
		if math.Abs(elevations[i]-want) > 0.01 {
			t.Fatalf("altitude[%d] = %v, attendu %v (toutes : %v)", i, elevations[i], want, elevations)
		}
	}
}

func TestWriteGPXMetadata(t *testing.T) {
	data, err := WriteGPX(testDetail())
	if err != nil {
		t.Fatalf("WriteGPX : %v", err)
	}
	out := string(data)
	for _, want := range []string{
		`<?xml`,
		`http://www.topografix.com/GPX/1/1`,
		`version="1.1"`,
		`<name>Balcon de Chamonix</name>`,
	} {
		if !strings.Contains(out, want) {
			t.Fatalf("sortie sans %q :\n%s", want, out)
		}
	}
}

func TestWriteGPXEscapesName(t *testing.T) {
	d := testDetail()
	d.Name = "Crêtes & Combes <GR>"
	data, err := WriteGPX(d)
	if err != nil {
		t.Fatalf("WriteGPX : %v", err)
	}
	out := string(data)
	if strings.Contains(out, "Crêtes & Combes <GR>") {
		t.Fatal("le nom doit être échappé en XML")
	}
	if !strings.Contains(out, "Crêtes &amp; Combes &lt;GR&gt;") {
		t.Fatalf("échappement inattendu :\n%s", out)
	}
}

func TestWriteGPXWithoutProfileOmitsElevations(t *testing.T) {
	d := testDetail()
	d.ElevationProfile = nil
	data, err := WriteGPX(d)
	if err != nil {
		t.Fatalf("WriteGPX : %v", err)
	}
	if strings.Contains(string(data), "<ele>") {
		t.Fatal("sans profil, pas de <ele>")
	}
}

func TestWriteGPXRejectsEmptyGeometry(t *testing.T) {
	d := testDetail()
	d.GeometryGeoJSON = json.RawMessage(`{"type":"MultiLineString","coordinates":[]}`)
	if _, err := WriteGPX(d); err == nil {
		t.Fatal("géométrie vide : erreur attendue")
	}
}
