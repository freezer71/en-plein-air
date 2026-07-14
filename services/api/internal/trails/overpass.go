package trails

import (
	"context"
	"fmt"
	"io"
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

// overpassPost envoie une requête Overpass QL et renvoie le corps de la
// première réponse 200. Si baseURL est renseigné (tests), il est utilisé seul ;
// sinon les miroirs publics sont parcourus. Chaque endpoint est réessayé une
// fois après une erreur réseau / 429 / 5xx, avec un court backoff.
func overpassPost(ctx context.Context, client *http.Client, baseURL, query, userAgent string) ([]byte, error) {
	endpoints := overpassMirrors
	if baseURL != "" {
		endpoints = []string{baseURL}
	}
	body := url.Values{"data": {query}}.Encode()

	var lastErr error
	for _, endpoint := range endpoints {
		for attempt := 0; attempt < 2; attempt++ {
			if attempt > 0 {
				select {
				case <-ctx.Done():
					return nil, ctx.Err()
				case <-time.After(time.Second):
				}
			}
			data, retryable, err := overpassTry(ctx, client, endpoint, body, userAgent)
			if err == nil {
				return data, nil
			}
			lastErr = err
			if !retryable {
				break // endpoint suivant : erreur non transitoire
			}
		}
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
