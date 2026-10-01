// Notifie IndexNow (Bing, Yandex, Seznam… — pas Google) des fiches
// indexables modifiées depuis une date : à lancer après un import.
//
//	DATABASE_URL=postgres://... go run ./cmd/indexnow [-since 24h] [-dry-run]
//
// La clé est publique par conception : le moteur la vérifie sur
// <site>/<clé>.txt (apps/web/public).
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"enpleinair/api/internal/trails"
)

const (
	key      = "aca57d367f5fc0963c6b8f56ce8b0477"
	endpoint = "https://api.indexnow.org/indexnow"
	// Plafond IndexNow par requête.
	maxURLsPerRequest = 10000
)

func main() {
	since := flag.Duration("since", 24*time.Hour, "fiches importées depuis cette durée (0 = toutes)")
	dryRun := flag.Bool("dry-run", false, "afficher les URL sans les envoyer")
	flag.Parse()

	ctx := context.Background()
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		log.Fatal("DATABASE_URL est requise")
	}
	siteURL := os.Getenv("EPA_SITE_URL")
	if siteURL == "" {
		siteURL = "https://enpleinair.koumalabs.org"
	}
	site, err := url.Parse(siteURL)
	if err != nil || site.Host == "" {
		log.Fatalf("EPA_SITE_URL invalide : %q", siteURL)
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Fatalf("connexion : %v", err)
	}
	defer pool.Close()
	store := trails.NewPgStore(pool)

	// Même liste que le sitemap : seules les fiches indexables sont notifiées.
	var urls []string
	for offset := 0; ; {
		page, err := store.ListSitemap(ctx, 5000, offset)
		if err != nil {
			log.Fatalf("liste des fiches : %v", err)
		}
		for _, e := range page {
			if *since == 0 || time.Since(e.UpdatedAt) <= *since {
				urls = append(urls, fmt.Sprintf("%s/sentiers/%s", siteURL, e.Slug))
			}
		}
		if len(page) < 5000 {
			break
		}
		offset += len(page)
	}
	log.Printf("%d fiches à notifier", len(urls))
	if *dryRun {
		for _, u := range urls {
			fmt.Println(u)
		}
		return
	}

	for start := 0; start < len(urls); start += maxURLsPerRequest {
		batch := urls[start:min(start+maxURLsPerRequest, len(urls))]
		body, _ := json.Marshal(map[string]any{
			"host":        site.Host,
			"key":         key,
			"keyLocation": fmt.Sprintf("%s/%s.txt", siteURL, key),
			"urlList":     batch,
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
		if err != nil {
			log.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json; charset=utf-8")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			log.Fatalf("IndexNow injoignable : %v", err)
		}
		msg, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		resp.Body.Close()
		// 200 = accepté, 202 = reçu, clé en cours de vérification.
		if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusAccepted {
			log.Fatalf("IndexNow : statut %d : %s", resp.StatusCode, msg)
		}
		log.Printf("  %d URL envoyées (statut %d)", len(batch), resp.StatusCode)
	}
}
