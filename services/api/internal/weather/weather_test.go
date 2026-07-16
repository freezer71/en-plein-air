package weather

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

// Réponse Open-Meteo minimale mais représentative (2 jours, 4 heures).
const cannedResponse = `{
  "current": {"time": "2026-07-10T14:00", "temperature_2m": 18.4, "wind_speed_10m": 12.5, "weather_code": 3},
  "hourly": {
    "time": ["2026-07-10T13:00", "2026-07-10T14:00", "2026-07-10T15:00", "2026-07-10T16:00"],
    "temperature_2m": [17.0, 18.4, 19.1, 18.0],
    "precipitation": [0.0, 0.0, 0.4, 1.2],
    "precipitation_probability": [5, 10, 45, 80],
    "wind_speed_10m": [10.0, 12.5, 15.0, 22.0],
    "weather_code": [2, 3, 61, 95]
  },
  "daily": {
    "time": ["2026-07-10", "2026-07-11"],
    "sunrise": ["2026-07-10T05:58", "2026-07-11T05:59"],
    "sunset": ["2026-07-10T21:28", "2026-07-11T21:27"],
    "weather_code": [61, 3],
    "temperature_2m_min": [12.0, 11.0],
    "temperature_2m_max": [19.1, 21.0],
    "precipitation_sum": [1.6, 0.0],
    "precipitation_probability_max": [80, 10],
    "wind_speed_10m_max": [22.0, 18.0]
  }
}`

// testNow est exprimé dans le fuseau Europe/Paris : les horodatages amont
// (timezone=Europe/Paris) sont comparés à cet instant, pas à un UTC naïf.
var testNow = time.Date(2026, 7, 10, 14, 30, 0, 0, parisLoc)

func newTestService(t *testing.T) (*Service, *atomic.Int32) {
	t.Helper()
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cannedResponse))
	}))
	t.Cleanup(upstream.Close)
	svc := New(upstream.URL, 10*time.Minute)
	svc.now = func() time.Time { return testNow }
	return svc, &calls
}

func TestForecastCondensesUpstreamResponse(t *testing.T) {
	svc, _ := newTestService(t)
	f, err := svc.Forecast(context.Background(), 45.92, 6.87, nil)
	if err != nil {
		t.Fatalf("Forecast : %v", err)
	}
	if f.Current.TemperatureC != 18.4 || f.Current.WeatherCode != 3 {
		t.Fatalf("current inattendu : %+v", f.Current)
	}
	// Seules les heures >= maintenant (14:30 → 15:00 et 16:00) sont gardées.
	if len(f.Hourly) != 2 {
		t.Fatalf("hourly = %d points, attendu 2 (les heures passées sont exclues) : %+v", len(f.Hourly), f.Hourly)
	}
	if f.Hourly[0].PrecipitationMm != 0.4 || f.Hourly[1].WeatherCode != 95 {
		t.Fatalf("hourly inattendu : %+v", f.Hourly)
	}
	if f.Sunset != "2026-07-10T21:28" {
		t.Fatalf("sunset = %q", f.Sunset)
	}
	if !f.FetchedAt.Equal(testNow) {
		t.Fatalf("fetchedAt = %v", f.FetchedAt)
	}
}

// Le bloc quotidien alimente « quand partir » : 7 jours demandés à l'amont,
// et chaque jour condensé avec code météo, précipitations, vent et soleil.
func TestForecastExposesDailyOutlook(t *testing.T) {
	var lastQuery atomic.Value
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastQuery.Store(r.URL.RawQuery)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cannedResponse))
	}))
	t.Cleanup(upstream.Close)
	svc := New(upstream.URL, 10*time.Minute)
	svc.now = func() time.Time { return testNow }

	f, err := svc.Forecast(context.Background(), 45.92, 6.87, nil)
	if err != nil {
		t.Fatalf("Forecast : %v", err)
	}

	q, _ := lastQuery.Load().(string)
	for _, want := range []string{"forecast_days=7", "precipitation_probability_max", "wind_speed_10m_max"} {
		if !strings.Contains(q, want) {
			t.Fatalf("requête amont sans %q : %s", want, q)
		}
	}

	if len(f.Daily) != 2 {
		t.Fatalf("daily = %d jours, attendu 2 : %+v", len(f.Daily), f.Daily)
	}
	d := f.Daily[0]
	if d.Date != "2026-07-10" || d.WeatherCode != 61 ||
		d.TemperatureMinC != 12.0 || d.TemperatureMaxC != 19.1 ||
		d.PrecipitationMm != 1.6 || d.PrecipitationProbability != 80 ||
		d.WindSpeedMaxKmh != 22.0 ||
		d.Sunrise != "2026-07-10T05:58" || d.Sunset != "2026-07-10T21:28" {
		t.Fatalf("premier jour inattendu : %+v", d)
	}
	if f.Daily[1].Date != "2026-07-11" || f.Daily[1].WeatherCode != 3 {
		t.Fatalf("second jour inattendu : %+v", f.Daily[1])
	}
}

// La frise « prochaines heures » des clients a besoin d'une journée
// complète : le condensé garde jusqu'à 24 points horaires futurs.
func TestForecastKeepsUpTo24HourlyPoints(t *testing.T) {
	times := make([]string, 0, 30)
	temps := make([]float64, 0, 30)
	precip := make([]float64, 0, 30)
	proba := make([]int, 0, 30)
	wind := make([]float64, 0, 30)
	codes := make([]int, 0, 30)
	for i := range 30 {
		times = append(times, time.Date(2026, 7, 10, 15, 0, 0, 0, time.UTC).
			Add(time.Duration(i)*time.Hour).Format("2006-01-02T15:04"))
		temps = append(temps, 15)
		precip = append(precip, 0)
		proba = append(proba, 5)
		wind = append(wind, 10)
		codes = append(codes, 1)
	}
	payload, err := json.Marshal(map[string]any{
		"hourly": map[string]any{
			"time": times, "temperature_2m": temps, "precipitation": precip,
			"precipitation_probability": proba, "wind_speed_10m": wind, "weather_code": codes,
		},
	})
	if err != nil {
		t.Fatalf("payload : %v", err)
	}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(payload)
	}))
	t.Cleanup(upstream.Close)
	svc := New(upstream.URL, 10*time.Minute)
	svc.now = func() time.Time { return testNow }

	f, err := svc.Forecast(context.Background(), 45.92, 6.87, nil)
	if err != nil {
		t.Fatalf("Forecast : %v", err)
	}
	if len(f.Hourly) != 24 {
		t.Fatalf("hourly = %d points, attendu 24", len(f.Hourly))
	}
}

func TestForecastUsesCacheWithinTTL(t *testing.T) {
	svc, calls := newTestService(t)
	ctx := context.Background()
	if _, err := svc.Forecast(ctx, 45.92, 6.87, nil); err != nil {
		t.Fatalf("1er appel : %v", err)
	}
	if _, err := svc.Forecast(ctx, 45.92, 6.87, nil); err != nil {
		t.Fatalf("2e appel : %v", err)
	}
	if calls.Load() != 1 {
		t.Fatalf("l'amont a été appelé %d fois, attendu 1 (cache)", calls.Load())
	}
	// Un point différent n'est pas servi par le même cache.
	if _, err := svc.Forecast(ctx, 44.00, 5.00, nil); err != nil {
		t.Fatalf("3e appel : %v", err)
	}
	if calls.Load() != 2 {
		t.Fatalf("l'amont a été appelé %d fois, attendu 2", calls.Load())
	}
}

// Deux appels à altitude identique doivent être servis par le cache : sans
// une clé formatant la valeur pointée (et non l'adresse), le cache ne servait
// jamais dès qu'une altitude était fournie.
func TestForecastCachesByElevation(t *testing.T) {
	svc, calls := newTestService(t)
	ctx := context.Background()
	elevA := 2000
	if _, err := svc.Forecast(ctx, 45.92, 6.87, &elevA); err != nil {
		t.Fatalf("1er appel : %v", err)
	}
	elevB := 2000 // même valeur, autre pointeur
	if _, err := svc.Forecast(ctx, 45.92, 6.87, &elevB); err != nil {
		t.Fatalf("2e appel : %v", err)
	}
	if calls.Load() != 1 {
		t.Fatalf("amont appelé %d fois à altitude identique, attendu 1 (cache)", calls.Load())
	}
	// Une altitude différente ne partage pas la même entrée de cache.
	elevC := 1500
	if _, err := svc.Forecast(ctx, 45.92, 6.87, &elevC); err != nil {
		t.Fatalf("3e appel : %v", err)
	}
	if calls.Load() != 2 {
		t.Fatalf("amont appelé %d fois, attendu 2 (altitude différente)", calls.Load())
	}
}

// Passé le TTL, l'entrée expirée n'est plus servie : l'amont est réinterrogé.
func TestForecastRefetchesAfterTTL(t *testing.T) {
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(cannedResponse))
	}))
	t.Cleanup(upstream.Close)
	svc := New(upstream.URL, 10*time.Minute)
	current := testNow
	svc.now = func() time.Time { return current }

	ctx := context.Background()
	if _, err := svc.Forecast(ctx, 45.92, 6.87, nil); err != nil {
		t.Fatalf("1er appel : %v", err)
	}
	current = current.Add(11 * time.Minute) // au-delà du TTL
	if _, err := svc.Forecast(ctx, 45.92, 6.87, nil); err != nil {
		t.Fatalf("2e appel : %v", err)
	}
	if calls.Load() != 2 {
		t.Fatalf("amont appelé %d fois, attendu 2 (cache expiré)", calls.Load())
	}
}

// Un statut amont non 200 se traduit par un 502 côté client.
func TestWeatherHandlerUpstreamErrorIs502(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "boom", http.StatusInternalServerError)
	}))
	t.Cleanup(upstream.Close)
	svc := New(upstream.URL, 10*time.Minute)
	svc.now = func() time.Time { return testNow }

	r := chi.NewRouter()
	r.Get("/v1/weather", svc.HandleForecast)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/weather?lat=45.92&lng=6.87", nil))
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("statut amont 500 : code = %d, attendu 502 : %s", rec.Code, rec.Body.String())
	}
	var body struct{ Code string }
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if body.Code != "weather_unavailable" {
		t.Fatalf("code d'erreur = %q, attendu weather_unavailable", body.Code)
	}
}

func TestWeatherHandlerValidatesParams(t *testing.T) {
	svc, _ := newTestService(t)
	r := chi.NewRouter()
	r.Get("/v1/weather", svc.HandleForecast)

	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/weather?lat=45.92", nil))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("lng manquante : code = %d, attendu 400", rec.Code)
	}

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/weather?lat=45.92&lng=6.87&elevation=2000", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, rec.Body.String())
	}
	var f Forecast
	if err := json.Unmarshal(rec.Body.Bytes(), &f); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if f.Current.TemperatureC != 18.4 {
		t.Fatalf("réponse inattendue : %+v", f)
	}
}
