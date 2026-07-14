package trails

import (
	"context"
	"encoding/json"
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

// TestUserTrailsIsolation : une trace importée n'est visible et manipulable que
// par son propriétaire ; celle d'autrui est indiscernable d'une inexistante.
func TestUserTrailsIsolation(t *testing.T) {
	store, pool := newTestStore(t)
	ctx := context.Background()

	alice := insertUser(t, pool, "alice@example.org")
	bob := insertUser(t, pool, "bob@example.org")

	points := []seed.Point{
		{Lat: 45.92, Lng: 6.87}, {Lat: 45.925, Lng: 6.88}, {Lat: 45.93, Lng: 6.89},
	}
	enriched := enrich(points, []float64{1000, 1100, 1050})
	detail, err := store.InsertUserTrail(ctx, alice, NewUserTrail{
		Name:         "Ma trace perso",
		Points:       points,
		Enrichment:   enriched,
		BivouacSpots: []BivouacSpot{{Lat: 45.925, Lng: 6.88, AlongM: 400, Score: 0.8}},
		Pois:         []TrailPoi{{Kind: "water", Lat: 45.925, Lng: 6.88, AlongM: 400}},
	})
	if err != nil {
		t.Fatalf("InsertUserTrail : %v", err)
	}
	if detail.ID == "" || detail.Name != "Ma trace perso" || detail.LengthM == 0 {
		t.Fatalf("détail inattendu : %+v", detail)
	}
	if detail.StartLat == nil || *detail.StartLat != 45.92 {
		t.Fatalf("point de départ inattendu : %+v", detail.StartLat)
	}
	if len(detail.BivouacSpots) != 1 || len(detail.Pois) != 1 {
		t.Fatalf("bivouacs/POI non renvoyés : %+v", detail)
	}
	var geom struct {
		Type        string         `json:"type"`
		Coordinates [][][2]float64 `json:"coordinates"`
	}
	if err := json.Unmarshal(detail.GeometryGeoJSON, &geom); err != nil || geom.Type != "MultiLineString" {
		t.Fatalf("géométrie non GeoJSON : %v (%+v)", err, geom)
	}

	// Alice voit sa trace.
	if list, err := store.ListUserTrails(ctx, alice); err != nil || len(list) != 1 {
		t.Fatalf("ListUserTrails(alice) : %+v, %v", list, err)
	}
	if _, err := store.GetUserTrail(ctx, alice, detail.ID); err != nil {
		t.Fatalf("GetUserTrail(alice) : %v", err)
	}

	// Bob ne voit rien et ne peut ni lire ni supprimer la trace d'Alice.
	if list, err := store.ListUserTrails(ctx, bob); err != nil || len(list) != 0 {
		t.Fatalf("ListUserTrails(bob) : %+v, %v", list, err)
	}
	if _, err := store.GetUserTrail(ctx, bob, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetUserTrail(bob) : err = %v, attendu ErrNotFound", err)
	}
	if err := store.DeleteUserTrail(ctx, bob, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("DeleteUserTrail(bob) : err = %v, attendu ErrNotFound", err)
	}
	// Alice voit toujours sa trace intacte après la tentative de Bob.
	if list, err := store.ListUserTrails(ctx, alice); err != nil || len(list) != 1 {
		t.Fatalf("trace d'Alice altérée par Bob : %+v, %v", list, err)
	}

	// Un id malformé est traité comme introuvable, pas comme une erreur interne.
	if _, err := store.GetUserTrail(ctx, alice, "pas-un-uuid"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("GetUserTrail(uuid invalide) : err = %v, attendu ErrNotFound", err)
	}

	// Alice supprime (soft delete) : plus listée, plus lisible, suppression idempotente.
	if err := store.DeleteUserTrail(ctx, alice, detail.ID); err != nil {
		t.Fatalf("DeleteUserTrail(alice) : %v", err)
	}
	if list, err := store.ListUserTrails(ctx, alice); err != nil || len(list) != 0 {
		t.Fatalf("après suppression : %+v, %v", list, err)
	}
	if _, err := store.GetUserTrail(ctx, alice, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("lecture après suppression : err = %v, attendu ErrNotFound", err)
	}
	if err := store.DeleteUserTrail(ctx, alice, detail.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("double suppression : err = %v, attendu ErrNotFound", err)
	}
}
