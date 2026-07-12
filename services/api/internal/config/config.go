package config

import (
	"fmt"
	"os"
	"strings"
	"time"
)

// Config regroupe la configuration lue depuis l'environnement.
type Config struct {
	// Env vaut "dev", "staging" ou "prod".
	Env  string
	Port string
	// DatabaseURL pointe vers le Postgres Supabase (pooler en mode session).
	// Vide en dev tant que la base n'est pas branchée : l'API démarre sans DB.
	DatabaseURL string

	// JWTSecret signe les access tokens (HS256). Obligatoire hors dev.
	JWTSecret  string
	AccessTTL  time.Duration
	RefreshTTL time.Duration

	// Audiences OAuth ; vides = fournisseur non configuré (l'endpoint
	// répond 503 oauth_not_configured).
	AppleClientID  string
	GoogleClientID string

	// WeatherBaseURL permet de basculer vers l'offre payante d'Open-Meteo
	// (customer-api) sans changer de code ; vide = endpoint gratuit.
	WeatherBaseURL string

	// GeocodeBaseURL surcharge l'endpoint du géocodage IGN Géoplateforme
	// (tests, bascule de fournisseur) ; vide = endpoint public.
	GeocodeBaseURL string

	// CORSOrigins liste les origines web autorisées (EPA_CORS_ORIGINS,
	// séparées par des virgules). En dev, localhost est toujours accepté.
	CORSOrigins []string
}

const devJWTSecret = "dev-secret-insecure-do-not-use"

func Load() (Config, error) {
	cfg := Config{
		Env:            getenv("EPA_ENV", "dev"),
		Port:           getenv("PORT", "8080"),
		DatabaseURL:    os.Getenv("DATABASE_URL"),
		JWTSecret:      os.Getenv("EPA_JWT_SECRET"),
		AccessTTL:      15 * time.Minute,
		RefreshTTL:     60 * 24 * time.Hour,
		AppleClientID:  os.Getenv("EPA_APPLE_CLIENT_ID"),
		GoogleClientID: os.Getenv("EPA_GOOGLE_CLIENT_ID"),
		WeatherBaseURL: os.Getenv("EPA_WEATHER_URL"),
		GeocodeBaseURL: os.Getenv("EPA_GEOCODE_URL"),
	}
	if raw := os.Getenv("EPA_CORS_ORIGINS"); raw != "" {
		for _, origin := range strings.Split(raw, ",") {
			if trimmed := strings.TrimSpace(origin); trimmed != "" {
				cfg.CORSOrigins = append(cfg.CORSOrigins, trimmed)
			}
		}
	}
	if cfg.Env != "dev" {
		if cfg.DatabaseURL == "" {
			return Config{}, fmt.Errorf("DATABASE_URL est obligatoire hors dev (EPA_ENV=%s)", cfg.Env)
		}
		if cfg.JWTSecret == "" {
			return Config{}, fmt.Errorf("EPA_JWT_SECRET est obligatoire hors dev (EPA_ENV=%s)", cfg.Env)
		}
	}
	if cfg.JWTSecret == "" {
		cfg.JWTSecret = devJWTSecret
	}
	return cfg, nil
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
