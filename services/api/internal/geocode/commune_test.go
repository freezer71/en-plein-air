package geocode

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func wfsServer(t *testing.T, body string, gotFilter *string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*gotFilter = r.URL.Query().Get("CQL_FILTER")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestCommuneAtReturnsContainingCommune(t *testing.T) {
	var q string
	srv := wfsServer(t, `{"features":[{"properties":{"nom_officiel":"Chamonix-Mont-Blanc",
		"code_insee_du_departement":"74"}}]}`, &q)
	c, err := (&IGN{CommunesWFSURL: srv.URL}).CommuneAt(context.Background(), 45.921, 6.869)
	if err != nil {
		t.Fatalf("CommuneAt : %v", err)
	}
	if c == nil || c.Name != "Chamonix-Mont-Blanc" || c.DepartementCode != "74" {
		t.Fatalf("commune inattendue : %+v", c)
	}
	// WFS 2.0 en EPSG:4326 : latitude d'abord.
	if q != "INTERSECTS(geometrie,POINT(45.921 6.869))" {
		t.Fatalf("filtre amont = %q", q)
	}
}

func TestCommuneAtOutsideFranceReturnsNil(t *testing.T) {
	var q string
	// Départ côté Italie (TMB) : aucun contour de commune française.
	srv := wfsServer(t, `{"features":[]}`, &q)
	c, err := (&IGN{CommunesWFSURL: srv.URL}).CommuneAt(context.Background(), 45.86, 7.02)
	if err != nil || c != nil {
		t.Fatalf("commune = %+v, err = %v ; attendu nil, nil", c, err)
	}
}

func TestDepartementName(t *testing.T) {
	for code, want := range map[string]string{
		"74": "Haute-Savoie", "2A": "Corse-du-Sud", "05": "Hautes-Alpes", "99": "",
	} {
		if got := DepartementName(code); got != want {
			t.Errorf("%s : %q, attendu %q", code, got, want)
		}
	}
}
