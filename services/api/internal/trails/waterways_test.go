package trails

import (
	"context"
	"encoding/json"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/seed"
)

// stubWaterways renvoie une rivière parallèle au tracé, à offsetM à l'est.
type stubWaterways struct {
	offsetM float64
	called  bool
}

func (s *stubWaterways) Waterways(_ context.Context, minLat, minLng, maxLat, maxLng float64) ([][]seed.Point, error) {
	s.called = true
	midLat := (minLat + maxLat) / 2
	dLng := s.offsetM / (111_320.0 * math.Cos(midLat*math.Pi/180))
	return [][]seed.Point{{
		{Lat: minLat, Lng: maxLng + dLng},
		{Lat: maxLat, Lng: maxLng + dLng},
	}}, nil
}

// GPX plat (~1,3 km à altitude constante) : idéal pour un bivouac.
const gpxFlat = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test">
  <trk><trkseg>
    <trkpt lat="45.9200" lon="6.8700"><ele>1000</ele></trkpt>
    <trkpt lat="45.9220" lon="6.8750"><ele>1001</ele></trkpt>
    <trkpt lat="45.9240" lon="6.8800"><ele>1000</ele></trkpt>
    <trkpt lat="45.9260" lon="6.8850"><ele>1001</ele></trkpt>
  </trkseg></trk>
</gpx>`

func TestAdminCreateComputesBivouacSpots(t *testing.T) {
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	water := &stubWaterways{offsetM: 150}
	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
		NewAdminHandler(store, nil, water).Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	pair, _ := authSvc.RegisterVerified(ctx, "admin3@example.org", "un mot de passe solide", "")
	_, _ = pool.Exec(ctx, `UPDATE users SET role='admin' WHERE email='admin3@example.org'`)

	payload, _ := json.Marshal(map[string]any{"name": "Replat de test", "gpx": gpxFlat})
	rec, created := adminJSON(t, r, http.MethodPost, "/v1/admin/trails", string(payload), pair.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("création : code = %d : %v", rec.Code, created)
	}
	if !water.called {
		t.Fatal("le fetcher de cours d'eau aurait dû être appelé")
	}

	slug, _ := created["slug"].(string)
	rec, body := adminJSON(t, r, http.MethodGet, "/v1/trails/"+slug+"/bivouac-spots", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("bivouac-spots : code = %d", rec.Code)
	}
	var out struct {
		Spots []BivouacSpot `json:"spots"`
	}
	raw, _ := json.Marshal(body)
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Spots) == 0 {
		t.Fatal("un tracé plat doit produire au moins un spot suggéré")
	}
	first := out.Spots[0]
	if first.WaterDistM == nil {
		t.Fatalf("waterDistM absent : %+v", first)
	}
	if first.Score <= 0 || first.Score > 1 {
		t.Fatalf("score hors bornes : %+v", first)
	}
}

// Si Overpass est indisponible, la création du sentier réussit quand même,
// avec des suggestions sans critère eau.
type failingWaterways struct{}

func (failingWaterways) Waterways(context.Context, float64, float64, float64, float64) ([][]seed.Point, error) {
	return nil, context.DeadlineExceeded
}

func TestAdminCreateSurvivesWaterwaysFailure(t *testing.T) {
	store, pool := newTestStore(t)
	issuer := auth.NewTokenIssuer([]byte("test"), 15*time.Minute, nil)
	authSvc := auth.NewService(auth.NewPgStore(pool), issuer, nil, nil, time.Hour)
	authHandler := auth.NewHandler(authSvc)

	r := chi.NewRouter()
	r.Route("/v1", func(r chi.Router) {
		NewHandler(store, "sel-de-test").Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
		NewAdminHandler(store, nil, failingWaterways{}).Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
	})

	ctx := context.Background()
	pair, _ := authSvc.RegisterVerified(ctx, "admin4@example.org", "un mot de passe solide", "")
	_, _ = pool.Exec(ctx, `UPDATE users SET role='admin' WHERE email='admin4@example.org'`)

	payload, _ := json.Marshal(map[string]any{"name": "Sans rivières", "gpx": gpxFlat})
	rec, created := adminJSON(t, r, http.MethodPost, "/v1/admin/trails", string(payload), pair.AccessToken)
	if rec.Code != http.StatusCreated {
		t.Fatalf("création : code = %d : %v", rec.Code, created)
	}

	slug, _ := created["slug"].(string)
	rec, body := adminJSON(t, r, http.MethodGet, "/v1/trails/"+slug+"/bivouac-spots", "", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("bivouac-spots : code = %d", rec.Code)
	}
	var out struct {
		Spots []BivouacSpot `json:"spots"`
	}
	raw, _ := json.Marshal(body)
	_ = json.Unmarshal(raw, &out)
	if len(out.Spots) == 0 {
		t.Fatal("les suggestions doivent exister même sans données d'eau")
	}
	if out.Spots[0].WaterDistM != nil {
		t.Fatalf("waterDistM doit être null sans données d'eau : %+v", out.Spots[0])
	}
}

// L'analyse Overpass des cours d'eau : parsing de la réponse JSON.
func TestOverpassWaterwaysParsing(t *testing.T) {
	var lastBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		lastBody = string(body)
		_, _ = w.Write([]byte(`{"elements":[
			{"type":"way","id":1,"geometry":[{"lat":45.92,"lon":6.871},{"lat":45.925,"lon":6.872}]},
			{"type":"way","id":2,"geometry":[{"lat":45.93,"lon":6.88}]}
		]}`))
	}))
	defer srv.Close()

	f := &OverpassWaterways{BaseURL: srv.URL}
	lines, err := f.Waterways(context.Background(), 45.9, 6.8, 46.0, 6.9)
	if err != nil {
		t.Fatalf("Waterways : %v", err)
	}
	if len(lines) != 2 || len(lines[0]) != 2 || lines[0][0].Lat != 45.92 {
		t.Fatalf("parsing inattendu : %+v", lines)
	}
	if !strings.Contains(lastBody, "waterway") {
		t.Fatalf("la requête Overpass doit filtrer waterway : %s", lastBody)
	}
}
