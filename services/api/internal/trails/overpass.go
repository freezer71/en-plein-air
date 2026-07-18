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

// overpassMirrors : instances publiques Overpass essayées dans l'ordre. Les
// instances publiques rate-limitent et tombent par intermittence ; sans repli
// ni réessai, un POI (eau, camp) manqué à l'import reste figé à zéro.
var overpassMirrors = []string{
	"https://overpass-api.de/api/interpreter",
	"https://overpass.kumi.systems/api/interpreter",
	"https://overpass.private.coffee/api/interpreter",
}

// overpassTryTimeout borne chaque tentative individuelle : un miroir surchargé
// met 7 à 9 s à répondre 504 (observé en prod) — sans borne courte, deux
// tentatives sur le même miroir épuisaient le budget d'enrichissement (25 s)
// avant même d'essayer les miroirs suivants.
const overpassTryTimeout = 7 * time.Second

// overpassPost envoie une requête Overpass QL et renvoie le corps de la
// première réponse 200. Si baseURL est renseigné (tests), il est utilisé seul ;
// sinon les miroirs publics sont parcourus : une première passe tente chaque
// endpoint une fois (bascule immédiate au suivant en cas d'échec), puis une
// seconde passe réessaie, après un court backoff, ceux tombés sur une erreur
// transitoire (réseau, 429, 5xx).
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
		var transient []string
		for _, endpoint := range retry {
			t0 := time.Now()
			tryCtx, cancel := context.WithTimeout(ctx, overpassTryTimeout)
			data, retryable, err := overpassTry(tryCtx, client, endpoint, body, userAgent)
			cancel()
			if err == nil {
				return data, nil
			}
			lastErr = err
			// Chaque tentative échouée est logguée : sans cela, un Overpass
			// muet en prod laissait des POI vides sans aucune trace.
			slog.Warn("tentative Overpass échouée",
				"endpoint", endpoint, "passe", pass,
				"durée", time.Since(t0).Round(time.Millisecond), "err", err)
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			if retryable {
				transient = append(transient, endpoint)
			}
		}
		retry = transient
	}
	return nil, fmt.Errorf("overpass injoignable : %w", lastErr)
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
