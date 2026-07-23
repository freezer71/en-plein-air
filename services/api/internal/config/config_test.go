package config

import (
	"testing"
)

// clearEnv remet à vide toutes les variables lues par Load pour isoler chaque
// cas de test de l'environnement ambiant (CI, shell local).
func clearEnv(t *testing.T) {
	t.Helper()
	for _, key := range []string{
		"EPA_ENV", "PORT", "DATABASE_URL", "EPA_JWT_SECRET",
		"EPA_APPLE_CLIENT_ID", "EPA_GOOGLE_CLIENT_ID",
		"EPA_WEATHER_URL", "EPA_GEOCODE_URL", "EPA_CORS_ORIGINS",
		"EPA_RESEND_API_KEY", "EPA_EMAIL_FROM", "EPA_RESEND_URL",
	} {
		t.Setenv(key, "")
	}
}

func TestLoadRejectsDatabaseWithoutSecret(t *testing.T) {
	clearEnv(t)
	// EPA_ENV absent ⇒ défaut fail-safe « prod » : une base configurée sans
	// secret doit échouer explicitement plutôt que retomber sur le secret de dev.
	t.Setenv("DATABASE_URL", "postgres://epa:epa@localhost:5432/epa")
	if _, err := Load(); err == nil {
		t.Fatal("une base configurée sans EPA_JWT_SECRET doit produire une erreur")
	}
}

func TestLoadDefaultsToProdFailSafe(t *testing.T) {
	clearEnv(t)
	// EPA_ENV non défini ne doit PAS valoir « dev » : sans base, on tombe sur
	// l'exigence prod (DATABASE_URL obligatoire), preuve que le défaut est prod.
	if _, err := Load(); err == nil {
		t.Fatal("sans EPA_ENV, le défaut doit être prod et exiger DATABASE_URL")
	}
}

func TestLoadRejectsDatabaseWithDevSecret(t *testing.T) {
	clearEnv(t)
	// Fournir explicitement le secret de dev ne doit pas contourner la garde.
	t.Setenv("DATABASE_URL", "postgres://epa:epa@localhost:5432/epa")
	t.Setenv("EPA_JWT_SECRET", devJWTSecret)
	if _, err := Load(); err == nil {
		t.Fatal("le secret de dev ne doit jamais être accepté avec une base configurée")
	}
}

func TestLoadRejectsProdWithDatabaseAndEmptySecret(t *testing.T) {
	clearEnv(t)
	t.Setenv("EPA_ENV", "prod")
	t.Setenv("DATABASE_URL", "postgres://epa:epa@localhost:5432/epa")
	if _, err := Load(); err == nil {
		t.Fatal("en prod avec une base mais sans secret, Load doit échouer")
	}
}

func TestLoadRejectsProdWithoutDatabase(t *testing.T) {
	clearEnv(t)
	t.Setenv("EPA_ENV", "prod")
	if _, err := Load(); err == nil {
		t.Fatal("hors dev, DATABASE_URL est obligatoire")
	}
}

func TestLoadDevWithoutDatabaseFallsBack(t *testing.T) {
	clearEnv(t)
	t.Setenv("EPA_ENV", "dev")
	// Mode dégradé réel : dev sans base → repli sur le secret de dev toléré.
	cfg, err := Load()
	if err != nil {
		t.Fatalf("dev sans base doit réussir : %v", err)
	}
	if cfg.JWTSecret != devJWTSecret {
		t.Fatalf("le secret de dev attendu en repli, obtenu %q", cfg.JWTSecret)
	}
}

func TestLoadDevWithDatabaseFallsBack(t *testing.T) {
	clearEnv(t)
	t.Setenv("EPA_ENV", "dev")
	// Workflow `make api` : dev + base locale + aucun secret → repli toléré, on
	// n'impose pas de secret au développeur local.
	t.Setenv("DATABASE_URL", "postgres://epa:epa@localhost:54322/epa")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("dev avec base locale doit réussir sans secret : %v", err)
	}
	if cfg.JWTSecret != devJWTSecret {
		t.Fatalf("le secret de dev attendu en repli, obtenu %q", cfg.JWTSecret)
	}
}

func TestLoadAcceptsDatabaseWithRealSecret(t *testing.T) {
	clearEnv(t)
	t.Setenv("DATABASE_URL", "postgres://epa:epa@localhost:5432/epa")
	t.Setenv("EPA_JWT_SECRET", "un-secret-de-production-suffisamment-long")
	t.Setenv("EPA_RESEND_API_KEY", "re_test_key")
	cfg, err := Load()
	if err != nil {
		t.Fatalf("base + vrai secret doit réussir : %v", err)
	}
	if cfg.JWTSecret == devJWTSecret {
		t.Fatal("le vrai secret ne doit pas être remplacé par celui de dev")
	}
}

func TestLoadRejectsProdWithoutResendKey(t *testing.T) {
	clearEnv(t)
	// Tout est fourni sauf la clé Resend : hors dev, Load doit échouer (la
	// vérification d'email étant bloquante, un signup sans envoi serait cassé).
	t.Setenv("DATABASE_URL", "postgres://epa:epa@localhost:5432/epa")
	t.Setenv("EPA_JWT_SECRET", "un-secret-de-production-suffisamment-long")
	if _, err := Load(); err == nil {
		t.Fatal("hors dev, EPA_RESEND_API_KEY est obligatoire")
	}
}
