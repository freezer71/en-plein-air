// Package weather proxifie Open-Meteo (modèles Météo-France) avec un cache
// mémoire : il lisse le quota gratuit (10 000 appels/jour) et prépare la
// bascule vers l'offre payante au passage freemium (variable d'URL de base).
package weather

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"time"

	// tzdata embarqué : garantit la disponibilité du fuseau Europe/Paris
	// même dans un conteneur minimal (sans base tz système).
	_ "time/tzdata"
)

// DefaultBaseURL est l'endpoint Open-Meteo intégrant AROME/ARPEGE.
const DefaultBaseURL = "https://api.open-meteo.com/v1/meteofrance"

// parisLoc est le fuseau des horodatages renvoyés par Open-Meteo
// (timezone=Europe/Paris). Repli sur UTC si la base tz est absente.
var parisLoc = loadParisLocation()

func loadParisLocation() *time.Location {
	loc, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		return time.UTC
	}
	return loc
}

// maxCacheEntries borne la taille du cache mémoire : la route météo est
// publique et non authentifiée, le cache ne doit pas croître indéfiniment.
const maxCacheEntries = 5000

type Current struct {
	TemperatureC float64 `json:"temperatureC"`
	WindSpeedKmh float64 `json:"windSpeedKmh"`
	// WeatherCode suit la nomenclature WMO d'Open-Meteo (0 = ciel clair,
	// 61+ = pluie, 95+ = orage…).
	WeatherCode int `json:"weatherCode"`
}

type HourPoint struct {
	Time                     string  `json:"time"`
	TemperatureC             float64 `json:"temperatureC"`
	PrecipitationMm          float64 `json:"precipitationMm"`
	PrecipitationProbability int     `json:"precipitationProbability"`
	WindSpeedKmh             float64 `json:"windSpeedKmh"`
	WeatherCode              int     `json:"weatherCode"`
}

// DayPoint condense une journée de prévision — la matière première du
// module « quand partir » (packages/core) côté clients.
type DayPoint struct {
	Date                     string  `json:"date"`
	WeatherCode              int     `json:"weatherCode"`
	TemperatureMinC          float64 `json:"temperatureMinC"`
	TemperatureMaxC          float64 `json:"temperatureMaxC"`
	PrecipitationMm          float64 `json:"precipitationMm"`
	PrecipitationProbability int     `json:"precipitationProbability"`
	WindSpeedMaxKmh          float64 `json:"windSpeedMaxKmh"`
	Sunrise                  string  `json:"sunrise"`
	Sunset                   string  `json:"sunset"`
}

type Forecast struct {
	// FetchedAt permet le bandeau « météo datant de X h » côté clients.
	FetchedAt time.Time   `json:"fetchedAt"`
	Current   Current     `json:"current"`
	Hourly    []HourPoint `json:"hourly"`
	Daily     []DayPoint  `json:"daily"`
	Sunrise   string      `json:"sunrise"`
	Sunset    string      `json:"sunset"`
}

type cacheEntry struct {
	forecast Forecast
	storedAt time.Time
}

type Service struct {
	baseURL string
	client  *http.Client
	ttl     time.Duration
	now     func() time.Time

	mu    sync.Mutex
	cache map[string]cacheEntry
}

func New(baseURL string, ttl time.Duration) *Service {
	if baseURL == "" {
		baseURL = DefaultBaseURL
	}
	return &Service{
		baseURL: baseURL,
		client:  &http.Client{Timeout: 15 * time.Second},
		ttl:     ttl,
		now:     time.Now,
		cache:   map[string]cacheEntry{},
	}
}

type upstreamResponse struct {
	Current struct {
		Temperature2m float64 `json:"temperature_2m"`
		WindSpeed10m  float64 `json:"wind_speed_10m"`
		WeatherCode   int     `json:"weather_code"`
	} `json:"current"`
	Hourly struct {
		Time                     []string  `json:"time"`
		Temperature2m            []float64 `json:"temperature_2m"`
		Precipitation            []float64 `json:"precipitation"`
		PrecipitationProbability []int     `json:"precipitation_probability"`
		WindSpeed10m             []float64 `json:"wind_speed_10m"`
		WeatherCode              []int     `json:"weather_code"`
	} `json:"hourly"`
	Daily struct {
		Time                        []string  `json:"time"`
		Sunrise                     []string  `json:"sunrise"`
		Sunset                      []string  `json:"sunset"`
		WeatherCode                 []int     `json:"weather_code"`
		Temperature2mMin            []float64 `json:"temperature_2m_min"`
		Temperature2mMax            []float64 `json:"temperature_2m_max"`
		PrecipitationSum            []float64 `json:"precipitation_sum"`
		PrecipitationProbabilityMax []int     `json:"precipitation_probability_max"`
		WindSpeed10mMax             []float64 `json:"wind_speed_10m_max"`
	} `json:"daily"`
}

// Forecast retourne les prévisions condensées au point demandé, corrigées de
// l'altitude quand elle est fournie.
func (s *Service) Forecast(ctx context.Context, lat, lng float64, elevation *int) (Forecast, error) {
	// Formater la valeur pointée (pas l'adresse) : sinon deux appels à même
	// altitude produisent des clés différentes et le cache ne sert jamais.
	elevKey := "nil"
	if elevation != nil {
		elevKey = strconv.Itoa(*elevation)
	}
	key := fmt.Sprintf("%.3f,%.3f,%s", lat, lng, elevKey)
	now := s.now()

	s.mu.Lock()
	if entry, ok := s.cache[key]; ok && now.Sub(entry.storedAt) < s.ttl {
		s.mu.Unlock()
		return entry.forecast, nil
	}
	s.mu.Unlock()

	url := fmt.Sprintf("%s?latitude=%.4f&longitude=%.4f"+
		"&current=temperature_2m,wind_speed_10m,weather_code"+
		"&hourly=temperature_2m,precipitation,precipitation_probability,wind_speed_10m,weather_code"+
		"&daily=sunrise,sunset,weather_code,temperature_2m_min,temperature_2m_max,"+
		"precipitation_sum,precipitation_probability_max,wind_speed_10m_max"+
		"&forecast_days=7&timezone=Europe%%2FParis",
		s.baseURL, lat, lng)
	if elevation != nil {
		url += fmt.Sprintf("&elevation=%d", *elevation)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return Forecast{}, err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return Forecast{}, fmt.Errorf("open-meteo injoignable : %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Forecast{}, fmt.Errorf("open-meteo : statut %d", resp.StatusCode)
	}
	var up upstreamResponse
	if err := json.NewDecoder(resp.Body).Decode(&up); err != nil {
		return Forecast{}, fmt.Errorf("open-meteo : réponse illisible : %w", err)
	}

	forecast := condense(up, now)

	s.mu.Lock()
	s.storeCache(key, cacheEntry{forecast: forecast, storedAt: now}, now)
	s.mu.Unlock()
	return forecast, nil
}

// storeCache enregistre une entrée en purgeant au passage les entrées
// expirées, et borne la taille du cache en évinçant la plus ancienne si
// nécessaire. Doit être appelée sous s.mu.
func (s *Service) storeCache(key string, entry cacheEntry, now time.Time) {
	for k, e := range s.cache {
		if now.Sub(e.storedAt) >= s.ttl {
			delete(s.cache, k)
		}
	}
	if _, exists := s.cache[key]; !exists && len(s.cache) >= maxCacheEntries {
		var oldestKey string
		var oldestAt time.Time
		for k, e := range s.cache {
			if oldestKey == "" || e.storedAt.Before(oldestAt) {
				oldestKey, oldestAt = k, e.storedAt
			}
		}
		if oldestKey != "" {
			delete(s.cache, oldestKey)
		}
	}
	s.cache[key] = entry
}

const maxHourlyPoints = 24

func condense(up upstreamResponse, now time.Time) Forecast {
	f := Forecast{
		FetchedAt: now,
		Current: Current{
			TemperatureC: up.Current.Temperature2m,
			WindSpeedKmh: up.Current.WindSpeed10m,
			WeatherCode:  up.Current.WeatherCode,
		},
	}
	for i, ts := range up.Hourly.Time {
		// Les horodatages amont sont en heure locale Europe/Paris : les parser
		// dans ce fuseau (et non en UTC) pour comparer au bon instant à now,
		// sinon on garderait des heures déjà passées en conteneur UTC.
		t, err := time.ParseInLocation("2006-01-02T15:04", ts, parisLoc)
		if err != nil || t.Before(now) {
			continue
		}
		f.Hourly = append(f.Hourly, HourPoint{
			Time:                     ts,
			TemperatureC:             at(up.Hourly.Temperature2m, i),
			PrecipitationMm:          at(up.Hourly.Precipitation, i),
			PrecipitationProbability: at(up.Hourly.PrecipitationProbability, i),
			WindSpeedKmh:             at(up.Hourly.WindSpeed10m, i),
			WeatherCode:              at(up.Hourly.WeatherCode, i),
		})
		if len(f.Hourly) == maxHourlyPoints {
			break
		}
	}
	for i, date := range up.Daily.Time {
		f.Daily = append(f.Daily, DayPoint{
			Date:                     date,
			WeatherCode:              at(up.Daily.WeatherCode, i),
			TemperatureMinC:          at(up.Daily.Temperature2mMin, i),
			TemperatureMaxC:          at(up.Daily.Temperature2mMax, i),
			PrecipitationMm:          at(up.Daily.PrecipitationSum, i),
			PrecipitationProbability: at(up.Daily.PrecipitationProbabilityMax, i),
			WindSpeedMaxKmh:          at(up.Daily.WindSpeed10mMax, i),
			Sunrise:                  at(up.Daily.Sunrise, i),
			Sunset:                   at(up.Daily.Sunset, i),
		})
	}
	if len(up.Daily.Sunrise) > 0 {
		f.Sunrise = up.Daily.Sunrise[0]
	}
	if len(up.Daily.Sunset) > 0 {
		f.Sunset = up.Daily.Sunset[0]
	}
	return f
}

func at[T any](s []T, i int) T {
	var zero T
	if i < len(s) {
		return s[i]
	}
	return zero
}

// HandleForecast est le handler HTTP : GET /v1/weather?lat=&lng=&elevation=.
func (s *Service) HandleForecast(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	lat, errLat := strconv.ParseFloat(q.Get("lat"), 64)
	lng, errLng := strconv.ParseFloat(q.Get("lng"), 64)
	if errLat != nil || errLng != nil || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		writeJSON(w, http.StatusBadRequest,
			map[string]string{"code": "invalid_coordinates", "message": "lat et lng sont requises"})
		return
	}
	var elevation *int
	if raw := q.Get("elevation"); raw != "" {
		if e, err := strconv.Atoi(raw); err == nil {
			elevation = &e
		}
	}
	forecast, err := s.Forecast(r.Context(), lat, lng, elevation)
	if err != nil {
		// Sans lat/lng : sur l'écran de guidage, c'est la position du
		// randonneur. L'erreur amont se diagnostique sans le point.
		slog.Error("météo amont indisponible", "err", err)
		writeJSON(w, http.StatusBadGateway,
			map[string]string{"code": "weather_unavailable", "message": "météo indisponible"})
		return
	}
	writeJSON(w, http.StatusOK, forecast)
}

func writeJSON(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(body)
}
