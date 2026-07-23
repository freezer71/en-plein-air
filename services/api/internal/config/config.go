package config

import (
	"errors"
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

	// ResendAPIKey authentifie l'envoi d'emails (vérification de compte) via
	// Resend. Obligatoire hors dev ; en dev, vide = LogSender (emails journalisés).
	ResendAPIKey string
	// EmailFrom est l'adresse expéditrice des emails transactionnels ; elle doit
	// appartenir à un domaine vérifié dans Resend.
	EmailFrom string
	// ResendBaseURL surcharge l'endpoint Resend (tests) ; vide = endpoint par défaut.
	ResendBaseURL string

	// CORSOrigins liste les origines web autorisées (EPA_CORS_ORIGINS,
	// séparées par des virgules). En dev, localhost est toujours accepté.
	CORSOrigins []string
}

const devJWTSecret = "dev-secret-insecure-do-not-use"

func Load() (Config, error) {
	cfg := Config{
		// Défaut « prod » fail-safe : un déploiement qui oublie EPA_ENV ne doit
		// pas retomber en mode dev et signer les tokens avec le secret de dev
		// (c'était la faille). Le dev local pose EPA_ENV=dev (voir .env.example).
		Env:            getenv("EPA_ENV", "prod"),
		Port:           getenv("PORT", "8080"),
		DatabaseURL:    os.Getenv("DATABASE_URL"),
		JWTSecret:      os.Getenv("EPA_JWT_SECRET"),
		AccessTTL:      15 * time.Minute,
		RefreshTTL:     60 * 24 * time.Hour,
		AppleClientID:  os.Getenv("EPA_APPLE_CLIENT_ID"),
		GoogleClientID: os.Getenv("EPA_GOOGLE_CLIENT_ID"),
		WeatherBaseURL: os.Getenv("EPA_WEATHER_URL"),
		GeocodeBaseURL: os.Getenv("EPA_GEOCODE_URL"),
		ResendAPIKey:   os.Getenv("EPA_RESEND_API_KEY"),
		EmailFrom:      getenv("EPA_EMAIL_FROM", "En Plein Air <verification@enpleinair.koumalabs.org>"),
		ResendBaseURL:  os.Getenv("EPA_RESEND_URL"),
	}
	if raw := os.Getenv("EPA_CORS_ORIGINS"); raw != "" {
		for _, origin := range strings.Split(raw, ",") {
			if trimmed := strings.TrimSpace(origin); trimmed != "" {
				cfg.CORSOrigins = append(cfg.CORSOrigins, trimmed)
			}
		}
	}
	if cfg.Env == "dev" {
		// Dev (mode dégradé sans base OU base locale) : le repli sur le secret de
		// dev est toléré pour ne pas imposer de configuration au développeur.
		if cfg.JWTSecret == "" {
			cfg.JWTSecret = devJWTSecret
		}
		return cfg, nil
	}
	// Hors dev, on suppose des données réelles : la base et un vrai secret sont
	// obligatoires, et le secret de dev ne doit JAMAIS signer de tokens (le repli
	// silencieux serait une faille critique).
	if cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL est obligatoire hors dev (EPA_ENV=%s)", cfg.Env)
	}
	if cfg.JWTSecret == "" || cfg.JWTSecret == devJWTSecret {
		return Config{}, errors.New("EPA_JWT_SECRET est obligatoire hors dev et doit différer du secret de dev ; il ne doit jamais signer de tokens sur des données réelles")
	}
	// La vérification d'email étant bloquante à l'inscription, une clé Resend
	// absente en prod rendrait tout nouveau compte inutilisable (aucun code
	// envoyé) : on échoue au démarrage plutôt que d'accepter des signups cassés.
	if cfg.ResendAPIKey == "" {
		return Config{}, fmt.Errorf("EPA_RESEND_API_KEY est obligatoire hors dev (EPA_ENV=%s) : l'envoi du code de vérification en dépend", cfg.Env)
	}
	return cfg, nil
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
