package trails

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// overpassMirrors : instances publiques Overpass mises en course. L'instance
// française (OSM-FR) en tête : hébergée en France, elle répond en < 1 s sur
// nos emprises quand les miroirs internationaux saturent (504 observés sur
// overpass-api.de, kumi et private.coffee simultanément le 2026-07-20 —
// résultat : zéro point d'eau pour l'utilisateur, même après recalcul).
var overpassMirrors = []string{
	"https://overpass.openstreetmap.fr/api/interpreter",
	"https://overpass-api.de/api/interpreter",
	"https://overpass.kumi.systems/api/interpreter",
	"https://overpass.private.coffee/api/interpreter",
}

// overpassTryTimeout borne chaque tentative individuelle : un miroir surchargé
// met 7 à 9 s à répondre 504 (observé en prod) — sans borne courte, deux
// tentatives sur le même miroir épuisaient le budget d'enrichissement
// avant même d'essayer les miroirs suivants.
const overpassTryTimeout = 7 * time.Second

// overpassHedgeDelay : délai avant d'ajouter le miroir suivant à la course
// quand le précédent n'a toujours pas répondu. Variable pour les tests.
var overpassHedgeDelay = 2 * time.Second

// overpassPost envoie une requête Overpass QL et renvoie le corps de la
// première réponse 200. Si baseURL est renseigné (tests), il est utilisé seul ;
// sinon les miroirs publics sont mis en course échelonnée (voir overpassRace) :
// une première passe, puis une seconde qui réessaie, après un court backoff,
// ceux tombés sur une erreur transitoire (réseau, 429, 5xx).
func overpassPost(ctx context.Context, client *http.Client, baseURL, query, userAgent string) ([]byte, error) {
	endpoints := overpassMirrors
	if baseURL != "" {
		endpoints = []string{baseURL}
	}
	body := url.Values{"data": {query}}.Encode()

	var lastErr error
	retry := endpoints
	for pass := 1; pass <= 2 && len(retry) > 0; pass++ {
		if pass > 1 {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-time.After(time.Second):
			}
		}
		data, transient, err := overpassRace(ctx, client, retry, pass, body, userAgent)
		if err == nil {
			return data, nil
		}
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		lastErr = err
		retry = transient
	}
	return nil, fmt.Errorf("overpass injoignable : %w", lastErr)
}

type overpassResult struct {
	endpoint  string
	data      []byte
	retryable bool
	err       error
}

// overpassRace met les endpoints en course échelonnée : le premier part tout de
// suite, un de plus rejoint la course toutes les overpassHedgeDelay (ou dès
// qu'un échec est reçu) tant qu'aucune réponse 200 n'est arrivée. La première
// réponse 200 gagne et annule les tentatives encore en vol. Si tout échoue,
// renvoie les endpoints tombés sur une erreur transitoire (réessayables) et la
// dernière erreur.
func overpassRace(ctx context.Context, client *http.Client, endpoints []string, pass int, body, userAgent string) ([]byte, []string, error) {
	raceCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	results := make(chan overpassResult, len(endpoints))
	launch := func(endpoint string) {
		go func() {
			t0 := time.Now()
			tryCtx, cancelTry := context.WithTimeout(raceCtx, overpassTryTimeout)
			data, retryable, err := overpassTry(tryCtx, client, endpoint, body, userAgent)
			cancelTry()
			// Chaque tentative réellement échouée est logguée (sans cela, un
			// Overpass muet en prod laissait des POI vides sans aucune trace) —
			// mais pas les perdants annulés parce qu'un miroir a déjà gagné.
			if err != nil && raceCtx.Err() == nil {
				slog.Warn("tentative Overpass échouée",
					"endpoint", endpoint, "passe", pass,
					"durée", time.Since(t0).Round(time.Millisecond), "err", err)
			}
			results <- overpassResult{endpoint: endpoint, data: data, retryable: retryable, err: err}
		}()
	}

	launched, received := 1, 0
	launch(endpoints[0])
	hedge := time.NewTimer(overpassHedgeDelay)
	defer hedge.Stop()

	var transient []string
	var lastErr error
	for {
		select {
		case <-ctx.Done():
			return nil, nil, ctx.Err()
		case <-hedge.C:
			if launched < len(endpoints) {
				launch(endpoints[launched])
				launched++
				hedge.Reset(overpassHedgeDelay)
			}
		case res := <-results:
			if res.err == nil {
				return res.data, nil, nil
			}
			received++
			lastErr = res.err
			if res.retryable {
				transient = append(transient, res.endpoint)
			}
			if launched < len(endpoints) {
				// Échec reçu : lancer le miroir suivant sans attendre le délai.
				launch(endpoints[launched])
				launched++
				if !hedge.Stop() {
					<-hedge.C
				}
				hedge.Reset(overpassHedgeDelay)
			} else if received == launched {
				return nil, transient, lastErr
			}
		}
	}
}

// overpassTry effectue une tentative ; retryable indique si l'échec justifie un
// réessai (erreur réseau, 429, 5xx).
func overpassTry(ctx context.Context, client *http.Client, endpoint, body, userAgent string) (data []byte, retryable bool, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(body))
	if err != nil {
		return nil, false, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", userAgent)

	resp, err := client.Do(req)
	if err != nil {
		return nil, true, err // erreur réseau : réessayable
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusOK {
		data, err := io.ReadAll(resp.Body)
		if err != nil {
			return nil, true, err
		}
		return data, false, nil
	}
	snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
	retryable = resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500
	return nil, retryable, fmt.Errorf("statut %d : %s", resp.StatusCode, snippet)
}
