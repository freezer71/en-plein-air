package migrations_test

import (
	"os"
	"strings"
	"testing"

	"enpleinair/api/migrations"
)

// TestEmbedContientLesSQL garantit que l'embed.FS de cmd/migrate reste
// synchronisé avec les fichiers .sql du dossier : chaque migration présente sur
// disque doit être embarquée (sinon le binaire déployé migrerait une version
// périmée du schéma sans erreur visible).
func TestEmbedContientLesSQL(t *testing.T) {
	surDisque := map[string]bool{}
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatalf("lecture du dossier migrations : %v", err)
	}
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".sql") {
			surDisque[e.Name()] = true
		}
	}
	if len(surDisque) == 0 {
		t.Fatal("aucun fichier .sql trouvé sur disque")
	}

	embarquées := map[string]bool{}
	files, err := migrations.FS.ReadDir(".")
	if err != nil {
		t.Fatalf("lecture de l'embed.FS : %v", err)
	}
	for _, f := range files {
		if strings.HasSuffix(f.Name(), ".sql") {
			embarquées[f.Name()] = true
		}
	}

	for name := range surDisque {
		if !embarquées[name] {
			t.Errorf("migration %q présente sur disque mais absente de l'embed.FS", name)
		}
	}
}
