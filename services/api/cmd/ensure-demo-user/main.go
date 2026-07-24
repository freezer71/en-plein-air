// Crée (ou remet en état) le compte de démonstration fourni à la review Apple.
// Idempotent : rejouable après une réinitialisation de base, une migration ou
// une suppression accidentelle du compte.
//
// La vérification d'email étant bloquante à la connexion, un reviewer Apple ne
// peut pas s'inscrire lui-même (le code à 6 chiffres part sur une boîte qu'il
// n'a pas). Ce binaire garantit donc un compte déjà vérifié, sans dépendre du
// backfill ponctuel de la migration 0010.
//
//	DATABASE_URL=postgres://... EPA_DEMO_EMAIL=... EPA_DEMO_PASSWORD=... \
//	  go run ./cmd/ensure-demo-user
package main

import (
	"context"
	"log"
	"os"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/auth"
)

// Aligné sur la règle d'inscription (auth.minPasswordLength) : un compte de
// review avec un mot de passe faible serait refusé côté formulaire.
const minDemoPasswordLength = 12

func main() {
	ctx := context.Background()

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL est requise")
	}
	email := strings.ToLower(strings.TrimSpace(os.Getenv("EPA_DEMO_EMAIL")))
	if email == "" {
		log.Fatal("EPA_DEMO_EMAIL est requise")
	}
	password := os.Getenv("EPA_DEMO_PASSWORD")
	if len(password) < minDemoPasswordLength {
		log.Fatalf("EPA_DEMO_PASSWORD est requise (%d caractères minimum)", minDemoPasswordLength)
	}

	hash, err := auth.HashPassword(password)
	if err != nil {
		log.Fatalf("hachage du mot de passe : %v", err)
	}

	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("connexion : %v", err)
	}
	defer pool.Close()

	tx, err := pool.Begin(ctx)
	if err != nil {
		log.Fatalf("transaction : %v", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Le compte peut préexister (créé à la main, ou soft-supprimé par un test de
	// suppression) : on le réactive et on le repasse en « email vérifié ».
	var userID string
	err = tx.QueryRow(ctx, `
		INSERT INTO users (email, display_name, email_verified)
		VALUES ($1, $2, true)
		ON CONFLICT (email) DO UPDATE
		   SET email_verified = true, deleted_at = NULL
		RETURNING id`,
		email, "Compte démo",
	).Scan(&userID)
	if err != nil {
		log.Fatalf("compte : %v", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO credentials (user_id, password_hash)
		VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE
		   SET password_hash = EXCLUDED.password_hash, updated_at = now()`,
		userID, hash,
	); err != nil {
		log.Fatalf("mot de passe : %v", err)
	}

	// Les sessions ouvertes avec l'ancien mot de passe ne doivent pas survivre à
	// une rotation (même règle que le changement de mot de passe côté app).
	if _, err := tx.Exec(ctx, `
		UPDATE refresh_tokens SET revoked_at = now()
		WHERE user_id = $1 AND revoked_at IS NULL`, userID,
	); err != nil {
		log.Fatalf("révocation des sessions : %v", err)
	}

	if err := tx.Commit(ctx); err != nil {
		log.Fatalf("commit : %v", err)
	}

	log.Printf("✓ compte de démo prêt : %s (id %s, email vérifié)", email, userID)
}
