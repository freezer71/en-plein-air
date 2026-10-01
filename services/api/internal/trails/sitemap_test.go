package trails

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
)

// Fixtures complémentaires : une fiche trop courte (< 1 km), une trace
// utilisateur publiée et une fiche à l'enrichissement en échec — aucune ne doit
// être proposée aux moteurs.
const nonIndexableSQL = `
INSERT INTO users (id, email) VALUES ('00000000-0000-0000-0000-0000000000aa', 'auteur@example.org');
INSERT INTO trails (osm_relation_id, slug, name, geom, geom_simplified,
	length_m, ascent_m, duration_est_min, owner_id, enrichment_status)
VALUES
 (201, 'aire-de-pique-nique-201', 'Aire de pique-nique',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.871 45.92))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.871 45.92))', 4326),
  400, 10, 6, NULL, 'done'),
 (NULL, 'trace-abcdef123456', 'Ma trace publiée',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  3000, 200, 60, '00000000-0000-0000-0000-0000000000aa', 'done'),
 (203, 'col-en-echec-203', 'Col en échec',
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  ST_GeomFromText('MULTILINESTRING((6.87 45.92,6.89 45.93))', 4326),
  3000, 200, 60, NULL, 'failed')
`

func TestSitemapListsOnlyIndexableTrails(t *testing.T) {
	store, pool := newTestStore(t)
	if _, err := pool.Exec(context.Background(), nonIndexableSQL); err != nil {
		t.Fatalf("fixtures : %v", err)
	}
	entries, err := store.ListSitemap(context.Background(), 100, 0)
	if err != nil {
		t.Fatalf("ListSitemap : %v", err)
	}
	if len(entries) != 2 || entries[0].Slug != "balcon-de-chamonix-101" ||
		entries[1].Slug != "tour-des-fiz-102" {
		t.Fatalf("entrées inattendues : %+v", entries)
	}
	if entries[0].UpdatedAt.IsZero() {
		t.Fatal("updatedAt absent")
	}
}

func TestGetBySlugExposesIndexable(t *testing.T) {
	store, pool := newTestStore(t)
	if _, err := pool.Exec(context.Background(), nonIndexableSQL); err != nil {
		t.Fatalf("fixtures : %v", err)
	}
	for slug, want := range map[string]bool{
		"balcon-de-chamonix-101":  true,
		"aire-de-pique-nique-201": false,
		"trace-abcdef123456":      false,
		"col-en-echec-203":        false,
	} {
		d, err := store.GetBySlug(context.Background(), slug, "")
		if err != nil {
			t.Fatalf("%s : %v", slug, err)
		}
		if d.Indexable != want {
			t.Errorf("%s : indexable = %v, attendu %v", slug, d.Indexable, want)
		}
	}
}

func TestSitemapEndpointPaginates(t *testing.T) {
	h, _ := newTestRouter(t)
	rec, body := get(t, h, "/v1/sitemap/trails?limit=1", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("code = %d : %s", rec.Code, body)
	}
	var out struct {
		Trails     []SitemapEntry `json:"trails"`
		NextOffset *int           `json:"nextOffset"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if len(out.Trails) != 1 || out.NextOffset == nil || *out.NextOffset != 1 {
		t.Fatalf("page 1 inattendue : %s", body)
	}

	rec, body = get(t, h, "/v1/sitemap/trails?limit=1&offset=1", "")
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("JSON : %v", err)
	}
	if rec.Code != http.StatusOK || len(out.Trails) != 1 || out.Trails[0].Slug != "tour-des-fiz-102" {
		t.Fatalf("page 2 inattendue : %s", body)
	}

	rec, _ = get(t, h, "/v1/sitemap/trails?limit=0", "")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("limit=0 : code = %d, attendu 400", rec.Code)
	}
}
