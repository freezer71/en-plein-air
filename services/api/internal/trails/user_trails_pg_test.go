package trails

import (
	"context"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/seed"
)

func insertUser(t *testing.T, pool *pgxpool.Pool, email string) string {
	t.Helper()
	var id string
	if err := pool.QueryRow(context.Background(),
		`INSERT INTO users (email) VALUES ($1) RETURNING id`, email,
	).Scan(&id); err != nil {
		t.Fatalf("user %s : %v", email, err)
	}
	return id
}

func catalogHasSlug(t *testing.T, store *PgStore, slug string) bool {
	t.Helper()
	list, err := store.List(context.Background(), ListParams{Limit: 100})
	if err != nil {
		t.Fatalf("List catalogue : %v", err)
	}
	for _, s := range list {
		if s.Slug == slug {
			return true
		}
	}
	return false
}

// TestUserTrailOwnershipAndPublication : une trace importée vit dans `trails`,
// privée par défaut (visible de son seul propriétaire, absente du catalogue),
// et peut être publiée (visible de tous, listée dans le catalogue).
func TestUserTrailOwnershipAndPublication(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	alice := insertUser(t, pool, "alice@example.org")
	bob := insertUser(t, pool, "bob@example.org")

	points := []seed.Point{
		{Lat: 45.92, Lng: 6.87}, {Lat: 45.925, Lng: 6.88}, {Lat: 45.93, Lng: 6.89},
	}
	enriched := enrich(points, []float64{1000, 1100, 1050})
	detail, err := store.InsertManual(ctx, ManualTrail{
		Name:       "Ma trace perso",
		Slug:       "ma-trace-perso-aaa",
		Points:     points,
		Enrichment: enriched,
		OwnerID:    &alice,
		Visibility: "private",
	})
	if err != nil {
		t.Fatalf("InsertManual : %v", err)
	}
	if detail.Visibility != "private" {
		t.Fatalf("visibilité = %q, attendu private", detail.Visibility)
	}
	if detail.OwnerID == nil || *detail.OwnerID != alice {
		t.Fatalf("owner = %v, attendu %s", detail.OwnerID, alice)
	}

	// Alice (propriétaire) voit sa trace privée ; anonyme et Bob ne la voient pas.
	if _, err := store.GetBySlug(ctx, detail.Slug, alice); err != nil {
		t.Fatalf("GetBySlug(alice) : %v", err)
	}
	if _, err := store.GetBySlug(ctx, detail.Slug, ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetBySlug(anonyme) : err = %v, attendu ErrNotFound", err)
	}
	if _, err := store.GetBySlug(ctx, detail.Slug, bob); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetBySlug(bob) : err = %v, attendu ErrNotFound", err)
	}

	// « Mes traces » : Alice a la sienne, Bob n'a rien.
	if list, err := store.ListMine(ctx, alice); err != nil || len(list) != 1 {
		t.Fatalf("ListMine(alice) : %+v, %v", list, err)
	}
	if list, err := store.ListMine(ctx, bob); err != nil || len(list) != 0 {
		t.Fatalf("ListMine(bob) : %+v, %v", list, err)
	}

	// Le catalogue public n'expose pas la trace privée.
	if catalogHasSlug(t, store, detail.Slug) {
		t.Fatalf("trace privée listée dans le catalogue")
	}

	// Accès par id : la trace d'autrui (ou un id malformé) est introuvable.
	if _, err := store.GetMine(ctx, bob, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetMine(bob) : err = %v, attendu ErrNotFound", err)
	}
	if _, err := store.GetMine(ctx, alice, "pas-un-uuid"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetMine(uuid invalide) : err = %v, attendu ErrNotFound", err)
	}

	// Publication : la trace devient publique.
	public := "public"
	if err := store.UpdateMine(ctx, alice, detail.ID, MinePatch{Visibility: &public}); err != nil {
		t.Fatalf("UpdateMine(publier) : %v", err)
	}
	if _, err := store.GetBySlug(ctx, detail.Slug, ""); err != nil {
		t.Fatalf("après publication, GetBySlug(anonyme) : %v", err)
	}
	if !catalogHasSlug(t, store, detail.Slug) {
		t.Fatalf("trace publiée absente du catalogue")
	}
	// Toujours listée dans « Mes traces » (publique comme privée).
	if list, err := store.ListMine(ctx, alice); err != nil || len(list) != 1 {
		t.Fatalf("ListMine(alice) après publication : %+v, %v", list, err)
	}

	// Bob ne peut pas supprimer la trace d'Alice ; Alice le peut (soft delete).
	if err := store.SoftDeleteMine(ctx, bob, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("SoftDeleteMine(bob) : err = %v, attendu ErrNotFound", err)
	}
	if err := store.SoftDeleteMine(ctx, alice, detail.ID); err != nil {
		t.Fatalf("SoftDeleteMine(alice) : %v", err)
	}
	// Supprimée : plus visible, plus listée (catalogue et Mes traces), suppression idempotente.
	if _, err := store.GetBySlug(ctx, detail.Slug, alice); !errors.Is(err, ErrNotFound) {
		t.Fatalf("après suppression, GetBySlug(alice) : err = %v, attendu ErrNotFound", err)
	}
	if catalogHasSlug(t, store, detail.Slug) {
		t.Fatalf("trace supprimée toujours dans le catalogue")
	}
	if list, err := store.ListMine(ctx, alice); err != nil || len(list) != 0 {
		t.Fatalf("ListMine(alice) après suppression : %+v, %v", list, err)
	}
	if err := store.SoftDeleteMine(ctx, alice, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("double suppression : err = %v, attendu ErrNotFound", err)
	}
}
