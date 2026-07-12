package geocode

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

type fakeFetcher struct {
	places []Place
	err    error
	gotQ   string
	gotLim int
}

func (f *fakeFetcher) Search(_ context.Context, q string, limit int) ([]Place, error) {
	f.gotQ, f.gotLim = q, limit
	return f.places, f.err
}

func doSearch(t *testing.T, h *Handler, path string) (*httptest.ResponseRecorder, []byte) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	rec := httptest.NewRecorder()
	h.HandleSearch(rec, req)
	return rec, rec.Body.Bytes()
}

func TestHandleSearchReturnsPlaces(t *testing.T) {
	ctx := "74"
	fake := &fakeFetcher{places: []Place{{Label: "Chamonix-Mont-Blanc", Lat: 45.93, Lng: 6.94, Context: &ctx}}}
	rec, body := doSearch(t, NewHandler(fake), "/v1/geocode?q=chamonix&limit=3")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Places []Place `json:"places"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Places) != 1 || out.Places[0].Label != "Chamonix-Mont-Blanc" {
		t.Fatalf("places : %+v", out.Places)
	}
	if fake.gotQ != "chamonix" || fake.gotLim != 3 {
		t.Fatalf("fetcher appelé avec (%q, %d)", fake.gotQ, fake.gotLim)
	}
}

func TestHandleSearchClampsLimit(t *testing.T) {
	fake := &fakeFetcher{}
	doSearch(t, NewHandler(fake), "/v1/geocode?q=x&limit=50")
	if fake.gotLim != 5 {
		t.Fatalf("limit = %d, attendu clampé à 5", fake.gotLim)
	}
}

func TestHandleSearchRequiresQuery(t *testing.T) {
	for _, path := range []string{"/v1/geocode", "/v1/geocode?q=%20%20"} {
		rec, _ := doSearch(t, NewHandler(&fakeFetcher{}), path)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s : code = %d, attendu 400", path, rec.Code)
		}
	}
}

func TestHandleSearchUpstreamErrorIs502(t *testing.T) {
	rec, body := doSearch(t, NewHandler(&fakeFetcher{err: errors.New("boom")}),
		"/v1/geocode?q=chamonix")
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
}

func TestHandleSearchEmptyIsArrayNotNull(t *testing.T) {
	rec, body := doSearch(t, NewHandler(&fakeFetcher{places: nil}), "/v1/geocode?q=nulle-part")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d", rec.Code)
	}
	var out map[string]json.RawMessage
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if string(out["places"]) != "[]" {
		t.Fatalf("places = %s, attendu []", out["places"])
	}
}

// Réponse réelle du géocodage Géoplateforme (index poi, q=chamonix),
// tronquée à deux features : la commune (sans city) et un lieu-dit homonyme
// de la Drôme (city + depcode).
const ignFixture = `{"type":"FeatureCollection","features":[
 {"type":"Feature","geometry":{"type":"Point","coordinates":[6.937577,45.929875]},
  "properties":{"name":["Chamonix-Mont-Blanc"],"toponym":"Chamonix-Mont-Blanc",
   "category":["administratif","commune"],"postcode":["74400"],"citycode":["74056"],
   "depcode":["74"],"classification":3,"territory":"METROPOLE","_type":"poi"}},
 {"type":"Feature","geometry":{"type":"Point","coordinates":[5.066482,44.531209]},
  "properties":{"name":["Chamonix"],"toponym":"Chamonix",
   "category":["lieu-dit habité","zone d'habitation"],"postcode":["26220"],
   "citycode":["26114"],"depcode":["26"],"city":["Dieulefit"],
   "classification":7,"territory":"METROPOLE","_type":"poi"}}],
 "query":"chamonix"}`

func TestIGNSearchParsesRealResponse(t *testing.T) {
	var gotQuery string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.RawQuery
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(ignFixture))
	}))
	defer server.Close()

	places, err := (&IGN{BaseURL: server.URL}).Search(context.Background(), "chamonix mt", 5)
	if err != nil {
		t.Fatalf("Search : %v", err)
	}
	if gotQuery != "q=chamonix+mt&index=poi&limit=5" {
		t.Fatalf("query amont : %q", gotQuery)
	}
	if len(places) != 2 {
		t.Fatalf("places : %+v", places)
	}
	commune := places[0]
	if commune.Label != "Chamonix-Mont-Blanc" || commune.Lat != 45.929875 || commune.Lng != 6.937577 {
		t.Fatalf("commune : %+v", commune)
	}
	if commune.Context == nil || *commune.Context != "74" {
		t.Fatalf("contexte commune : %v", commune.Context)
	}
	lieuDit := places[1]
	if lieuDit.Context == nil || *lieuDit.Context != "Dieulefit, 26" {
		t.Fatalf("contexte lieu-dit : %v", lieuDit.Context)
	}
}

func TestIGNSearchUpstreamFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "gateway timeout", http.StatusGatewayTimeout)
	}))
	defer server.Close()

	if _, err := (&IGN{BaseURL: server.URL}).Search(context.Background(), "x", 5); err == nil {
		t.Fatal("erreur attendue sur statut amont 504")
	}
}
