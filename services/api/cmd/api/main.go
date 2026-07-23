package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/config"
	"enpleinair/api/internal/db"
	"enpleinair/api/internal/email"
	"enpleinair/api/internal/httpserver"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	// Logger par défaut : les proxys amont (weather, geocode) journalisent
	// via slog.Default() ; on veut le même format JSON.
	slog.SetDefault(logger)

	cfg, err := config.Load()
	if err != nil {
		logger.Error("configuration invalide", "err", err)
		os.Exit(1)
	}

	var pool *pgxpool.Pool
	var authSvc *auth.Service
	if cfg.DatabaseURL != "" {
		pool, err = db.Connect(context.Background(), cfg.DatabaseURL)
		if err != nil {
			logger.Error("connexion à la base impossible", "err", err)
			os.Exit(1)
		}
		defer pool.Close()
		logger.Info("base de données connectée")

		issuer := auth.NewTokenIssuer([]byte(cfg.JWTSecret), cfg.AccessTTL, nil)
		verifier := auth.NewOIDCVerifier(cfg.AppleClientID, cfg.GoogleClientID)
		var sender email.Sender
		if cfg.ResendAPIKey != "" {
			sender = email.NewResend(cfg.ResendAPIKey, cfg.EmailFrom, cfg.ResendBaseURL)
		} else {
			// Dev sans clé Resend : les emails (dont le code de vérification) sont
			// journalisés au lieu d'être envoyés.
			sender = email.LogSender{}
			logger.Warn("EPA_RESEND_API_KEY absente : emails journalisés (LogSender de dev)")
		}
		authSvc = auth.NewService(auth.NewPgStore(pool), issuer, verifier, sender, cfg.RefreshTTL)
	} else {
		logger.Warn("DATABASE_URL absente : API démarrée sans base ni auth (dev)")
	}

	srv := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: httpserver.New(cfg, pool, authSvc),
		// Bornes contre les clients lents (slowloris) et les connexions
		// oisives : sans elles, un client pourrait garder une connexion
		// ouverte indéfiniment.
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("API démarrée", "port", cfg.Port, "env", cfg.Env)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("serveur arrêté", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		logger.Error("arrêt propre impossible", "err", err)
	}
	logger.Info("API arrêtée")
}
