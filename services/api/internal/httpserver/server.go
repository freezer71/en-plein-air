package httpserver

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/admin"
	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/config"
	"enpleinair/api/internal/geocode"
	"enpleinair/api/internal/trails"
	"enpleinair/api/internal/trips"
	"enpleinair/api/internal/weather"
	"enpleinair/api/internal/zones"
)

// New construit le routeur HTTP de l'API. pool et authSvc peuvent être nil
// en dev tant que la base n'est pas configurée — /health le signale et les
// routes d'auth ne sont pas montées.
// Les groupes de routes métier (trails, outings, shares, live, weather,
// packs) seront montés ici au fil des jalons.
func New(cfg config.Config, pool *pgxpool.Pool, authSvc *auth.Service) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	// Formateur maison (logger.go) : le Logger de chi écrirait la query string
	// et l'IP, donc les coordonnées GPS et les recherches des utilisateurs.
	r.Use(requestLogger())
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(corsMiddleware(cfg.CORSOrigins, cfg.Env == "dev"))

	r.Get("/health", handleHealth(cfg, pool))

	weatherSvc := weather.New(cfg.WeatherBaseURL, 10*time.Minute)
	geocodeHandler := geocode.NewHandler(&geocode.IGN{BaseURL: cfg.GeocodeBaseURL})

	r.Route("/v1", func(r chi.Router) {
		r.Get("/weather", weatherSvc.HandleForecast)
		r.Get("/geocode", geocodeHandler.HandleSearch)
		if authSvc != nil {
			authHandler := auth.NewHandler(authSvc)
			authHandler.Mount(r)
			if pool != nil {
				trailStore := trails.NewPgStore(pool)
				// Le secret JWT sert aussi de clé au HMAC qui anonymise l'IP
				// des signalements envoyés sans compte.
				trails.NewHandler(trailStore, cfg.JWTSecret).
					Mount(r, authHandler.RequireAuth, authHandler.OptionalAuth)
				trails.NewMineHandler(trailStore, nil, nil).Mount(r, authHandler.RequireAuth)
				trails.NewAdminHandler(trailStore, nil, nil).
					Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
				admin.NewHandler(admin.NewPgStore(pool), authSvc).
					Mount(r, authHandler.RequireAuth, authHandler.RequireAdmin)
				trips.NewHandler(trips.NewPgStore(pool)).Mount(r, authHandler.RequireAuth)
				zones.NewHandler(zones.NewPgStore(pool)).Mount(r, authHandler.OptionalAuth)
			}
		}
		// Jalons suivants : outings, shares, live, packs
	})

	return r
}
