package importer

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

const overpassFixture = `{"elements":[
 {"id":101,"tags":{"name":"Col de Tricot","route":"hiking"},"members":[
   {"type":"way","role":"","geometry":[{"lat":45.85,"lon":6.75},{"lat":45.86,"lon":6.76}]},
   {"type":"way","role":"alternative","geometry":[{"lat":45.9,"lon":6.8},{"lat":45.91,"lon":6.81}]},
   {"type":"node","role":"","geometry":null}]},
 {"id":102,"tags":{"name":"Tour des Fiz","route":"hiking"},"members":[
   {"type":"way","role":"forward","geometry":[{"lat":46.0,"lon":6.7},{"lat":46.01,"lon":6.71}]}]}
]}`

func TestRelationsParseEtFiltreLesRoles(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, overpassFixture)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	rels, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0})
	if err != nil {
		t.Fatalf("Relations : %v", err)
	}
	if len(rels) != 2 {
		t.Fatalf("len = %d, attendu 2", len(rels))
	}
	if rels[0].ID != 101 || rels[0].Tags["name"] != "Col de Tricot" {
		t.Fatalf("rels[0] = %+v", rels[0])
	}
	// Le membre "alternative" et le node sont écartés : 1 seul way retenu.
	if len(rels[0].Ways) != 1 || len(rels[0].Ways[0]) != 2 {
		t.Fatalf("Ways = %v, attendu 1 way de 2 points", rels[0].Ways)
	}
}

func TestRelationsUtiliseLeCache(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		fmt.Fprint(w, overpassFixture)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	for i := 0; i < 2; i++ {
		if _, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0}); err != nil {
			t.Fatalf("appel %d : %v", i, err)
		}
	}
	if hits != 1 {
		t.Fatalf("hits serveur = %d, attendu 1 (2e appel servi par le cache)", hits)
	}
}

func TestRelationsRemarkPartielRejeteEtNestPasMisEnCache(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		// Overpass renvoie parfois du 200 avec un "remark" de timeout et
		// des elements tronqués : ce n'est pas une tuile réussie.
		fmt.Fprint(w, `{"remark":"runtime error: Query timed out in \"query\" at line 1 after 180 seconds.","elements":[]}`)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	if _, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0}); err == nil {
		t.Fatal("remark non vide : erreur attendue")
	}
	// Rien ne doit avoir été mis en cache : le 2e appel doit retaper le
	// serveur au lieu de resservir la réponse partielle en boucle.
	if _, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0}); err == nil {
		t.Fatal("remark non vide (2e appel) : erreur attendue")
	}
	if calls != 2 {
		t.Fatalf("appels serveur = %d, attendu 2 (aucune mise en cache d'une réponse partielle)", calls)
	}
}

func TestRelationsRetrySur429(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		fmt.Fprint(w, overpassFixture)
	}))
	defer srv.Close()

	f := &OverpassTiles{BaseURL: srv.URL, Cache: &Cache{Dir: t.TempDir()}}
	rels, err := f.Relations(context.Background(), "45.50_6.50", BBox{45.5, 6.5, 46.0, 7.0})
	if err != nil || len(rels) != 2 {
		t.Fatalf("retry : err=%v len=%d, attendu 2 relations après 429", err, len(rels))
	}
}
