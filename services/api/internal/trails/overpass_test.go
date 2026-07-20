package trails

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

// Un 429 (rate-limit) transitoire est réessayé, puis réussit.
func TestOverpassPostRetriesOnRateLimit(t *testing.T) {
	var calls int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if atomic.AddInt32(&calls, 1) == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()

	body, err := overpassPost(context.Background(), srv.Client(), srv.URL, "q", "ua")
	if err != nil {
		t.Fatalf("err = %v", err)
	}
	if string(body) != `{"ok":true}` {
		t.Fatalf("body = %s", body)
	}
	if atomic.LoadInt32(&calls) != 2 {
		t.Fatalf("calls = %d, attendu 2 (429 puis 200)", calls)
	}
}

// Un miroir en panne (5xx) fait basculer sur le suivant.
func TestOverpassPostFallsBackToNextMirror(t *testing.T) {
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer down.Close()
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer up.Close()

	orig := overpassMirrors
	overpassMirrors = []string{down.URL, up.URL}
	defer func() { overpassMirrors = orig }()

	body, err := overpassPost(context.Background(), &http.Client{}, "", "q", "ua")
	if err != nil || string(body) != `{"ok":true}` {
		t.Fatalf("body = %s, err = %v", body, err)
	}
}

// Un miroir lent ne bloque pas la course : le suivant est lancé après
// overpassHedgeDelay et sa réponse 200 gagne sans attendre le timeout du lent.
func TestOverpassPostHedgesSlowMirror(t *testing.T) {
	slow := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done(): // annulé dès que le rapide a gagné
		case <-time.After(2 * time.Second):
		}
		w.WriteHeader(http.StatusGatewayTimeout)
	}))
	defer slow.Close()
	fast := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer fast.Close()

	origMirrors, origDelay := overpassMirrors, overpassHedgeDelay
	overpassMirrors = []string{slow.URL, fast.URL}
	overpassHedgeDelay = 50 * time.Millisecond
	defer func() { overpassMirrors, overpassHedgeDelay = origMirrors, origDelay }()

	t0 := time.Now()
	body, err := overpassPost(context.Background(), &http.Client{}, "", "q", "ua")
	if err != nil || string(body) != `{"ok":true}` {
		t.Fatalf("body = %s, err = %v", body, err)
	}
	if d := time.Since(t0); d > time.Second {
		t.Fatalf("course en %v : le miroir rapide aurait dû gagner bien avant", d)
	}
}

// Tous les endpoints en échec → erreur.
func TestOverpassPostAllFail(t *testing.T) {
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer down.Close()

	orig := overpassMirrors
	overpassMirrors = []string{down.URL}
	defer func() { overpassMirrors = orig }()

	if _, err := overpassPost(context.Background(), &http.Client{}, "", "q", "ua"); err == nil {
		t.Fatal("attendu une erreur quand tous les endpoints échouent")
	}
}
