package importer

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"enpleinair/api/internal/seed"
)

func TestElevationsParLots(t *testing.T) {
	var counts []int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lons := strings.Split(r.URL.Query().Get("lon"), "|")
		counts = append(counts, len(lons))
		elevs := make([]string, len(lons))
		for i := range elevs {
			elevs[i] = fmt.Sprintf("%d", 1000+i)
		}
		fmt.Fprintf(w, `{"elevations":[%s]}`, strings.Join(elevs, ","))
	}))
	defer srv.Close()

	pts := make([]seed.Point, 200)
	for i := range pts {
		pts[i] = seed.Point{Lat: 45.9, Lng: 6.8 + float64(i)*0.0001}
	}
	f := &IGNElevation{BaseURL: srv.URL}
	elevs, err := f.Elevations(context.Background(), pts)
	if err != nil {
		t.Fatalf("Elevations : %v", err)
	}
	if len(elevs) != 200 {
		t.Fatalf("len = %d, attendu 200", len(elevs))
	}
	if len(counts) != 2 || counts[0] != 150 || counts[1] != 50 {
		t.Fatalf("lots = %v, attendu [150 50]", counts)
	}
	if elevs[0] != 1000 || elevs[150] != 1000 {
		t.Fatalf("ordre des lots : elevs[0]=%v elevs[150]=%v", elevs[0], elevs[150])
	}
}

func TestElevationsRetryPuisErreur(t *testing.T) {
	tries := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tries++
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer srv.Close()

	f := &IGNElevation{BaseURL: srv.URL}
	_, err := f.Elevations(context.Background(), []seed.Point{{Lat: 45.9, Lng: 6.8}})
	if err == nil {
		t.Fatal("erreur attendue après épuisement des tentatives")
	}
	if tries != 3 {
		t.Fatalf("tentatives = %d, attendu 3", tries)
	}
}

func TestElevationsNodataIGNHorsCouverture(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// -99999 : valeur IGN pour un point hors couverture RGE ALTI.
		fmt.Fprint(w, `{"elevations":[1200.5,-99999]}`)
	}))
	defer srv.Close()

	f := &IGNElevation{BaseURL: srv.URL}
	_, err := f.Elevations(context.Background(), []seed.Point{{Lat: 45.9, Lng: 6.8}, {Lat: 45.91, Lng: 6.81}})
	if err == nil {
		t.Fatal("point nodata IGN : erreur attendue")
	}
}

func TestElevationsReponseIncomplete(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"elevations":[1.0]}`)
	}))
	defer srv.Close()

	f := &IGNElevation{BaseURL: srv.URL}
	_, err := f.Elevations(context.Background(), []seed.Point{{Lat: 45.9, Lng: 6.8}, {Lat: 45.91, Lng: 6.81}})
	if err == nil {
		t.Fatal("réponse incomplète : erreur attendue")
	}
}
