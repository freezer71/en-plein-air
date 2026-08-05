package importer

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"enpleinair/api/internal/seed"
)

// Altimétrie IGN Géoplateforme (RGE ALTI, ~1-5 m de résolution) — remplace
// Open-Meteo (~90 m) du seed pilote : c'est elle qui rend les dénivelés
// crédibles. Service public sans clé, lots de 150 points par requête GET.
const (
	defaultAltiURL = "https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json"
	altiBatch      = 150
	altiAttempts   = 3
	// nodataThreshold : l'IGN renvoie -99999 pour un point hors couverture ;
	// on se garde une marge sous ce seuil plutôt que de comparer à la
	// valeur exacte.
	nodataThreshold = -9999.0
)

// IGNElevation interroge le service de calcul altimétrique IGN.
// BaseURL surchargée en test ; Sleep = pause entre lots et base du backoff
// (0 en test).
type IGNElevation struct {
	Client  *http.Client
	BaseURL string
	Sleep   time.Duration
}

func (f *IGNElevation) Elevations(ctx context.Context, points []seed.Point) ([]float64, error) {
	client := f.Client
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	base := f.BaseURL
	if base == "" {
		base = defaultAltiURL
	}
	out := make([]float64, 0, len(points))
	for start := 0; start < len(points); start += altiBatch {
		end := min(start+altiBatch, len(points))
		batch, err := f.fetchBatch(ctx, client, base, points[start:end])
		if err != nil {
			return nil, err
		}
		out = append(out, batch...)
		if end < len(points) {
			sleepCtx(ctx, f.Sleep)
		}
	}
	return out, nil
}

func (f *IGNElevation) fetchBatch(ctx context.Context, client *http.Client, base string, pts []seed.Point) ([]float64, error) {
	lons := make([]string, len(pts))
	lats := make([]string, len(pts))
	for i, p := range pts {
		lons[i] = fmt.Sprintf("%.6f", p.Lng)
		lats[i] = fmt.Sprintf("%.6f", p.Lat)
	}
	u := fmt.Sprintf("%s?lon=%s&lat=%s&resource=ign_rge_alti_wld&zonly=true",
		base, strings.Join(lons, "|"), strings.Join(lats, "|"))

	var lastErr error
	for attempt := 0; attempt < altiAttempts; attempt++ {
		if attempt > 0 {
			sleepCtx(ctx, f.Sleep*time.Duration(1<<attempt))
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		elevs, err := fetchAltiOnce(ctx, client, u, len(pts))
		if err == nil {
			return elevs, nil
		}
		lastErr = err
	}
	return nil, fmt.Errorf("altimétrie IGN : %w", lastErr)
}

func fetchAltiOnce(ctx context.Context, client *http.Client, u string, want int) ([]float64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return nil, fmt.Errorf("statut %d : %s", resp.StatusCode, body)
	}
	var out struct {
		Elevations []float64 `json:"elevations"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	if len(out.Elevations) != want {
		return nil, fmt.Errorf("réponse incomplète (%d/%d points)", len(out.Elevations), want)
	}
	for _, e := range out.Elevations {
		// L'IGN renvoie -99999 hors couverture (RGE ALTI ne couvre pas tout
		// le territoire) : un D+ calculé sur cette valeur serait aberrant et
		// ferait rejeter à tort un sentier légitime (donc purgeable).
		if e <= nodataThreshold {
			return nil, fmt.Errorf("point hors couverture")
		}
	}
	return out.Elevations, nil
}

// sleepCtx dort d, interruptible par le contexte. d <= 0 : retour immédiat
// (les tests passent Sleep = 0).
func sleepCtx(ctx context.Context, d time.Duration) {
	if d <= 0 {
		return
	}
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}
