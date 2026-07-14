// Commande migrate : applique les migrations goose (embarquées) sur la base
// pointée par DATABASE_URL, puis se termine. Conçue pour le preDeployCommand
// Railway, exécutée avant chaque démarrage de l'API.
package main

import (
	"database/sql"
	"log/slog"
	"os"

	_ "github.com/jackc/pgx/v5/stdlib" // driver database/sql « pgx »
	"github.com/pressly/goose/v3"

	"enpleinair/api/migrations"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		logger.Error("DATABASE_URL est obligatoire pour appliquer les migrations")
		os.Exit(1)
	}

	db, err := sql.Open("pgx", dbURL)
	if err != nil {
		logger.Error("ouverture de la base impossible", "err", err)
		os.Exit(1)
	}
	defer db.Close()

	goose.SetBaseFS(migrations.FS)
	if err := goose.SetDialect("postgres"); err != nil {
		logger.Error("dialecte goose invalide", "err", err)
		os.Exit(1)
	}

	if err := goose.Up(db, "."); err != nil {
		logger.Error("application des migrations impossible", "err", err)
		os.Exit(1)
	}

	logger.Info("migrations appliquées")
}
