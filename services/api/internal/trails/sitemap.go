package trails

import (
	"context"
	"net/http"
	"strconv"
	"time"
)

// indexableCondition est le critère unique « fiche proposée aux moteurs de
// recherche » : un sentier du catalogue (pas une trace utilisateur), public,
// enrichi, et assez renseigné pour porter une fiche utile (≥ 1 km, dénivelé et
// durée connus). Il alimente à la fois le sitemap et le drapeau `indexable` de
// la fiche (→ noindex côté web) : un seul endroit à modifier.
const indexableCondition = `(t.owner_id IS NULL AND t.visibility = 'public'
	AND t.deleted_at IS NULL AND t.enrichment_status = 'done'
	AND t.length_m >= 1000 AND t.ascent_m IS NOT NULL
	AND t.duration_est_min IS NOT NULL)`

// sitemapMaxLimit : taille de page maximale de /sitemap/trails (un fichier
// sitemap côté web par page).
const sitemapMaxLimit = 5000

type SitemapEntry struct {
	Slug string `json:"slug"`
	// Date du dernier import des données du sentier (re-synchronisation OSM
	// comprise).
	UpdatedAt time.Time `json:"updatedAt"`
}

// ListSitemap renvoie les fiches indexables triées par slug (ordre stable pour
// la pagination par offset).
func (s *PgStore) ListSitemap(ctx context.Context, limit, offset int) ([]SitemapEntry, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.slug, t.imported_at
		FROM trails t
		WHERE `+indexableCondition+`
		ORDER BY t.slug
		LIMIT $1 OFFSET $2`, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SitemapEntry{}
	for rows.Next() {
		var e SitemapEntry
		if err := rows.Scan(&e.Slug, &e.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (h *Handler) listSitemap(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit := sitemapMaxLimit
	if raw := q.Get("limit"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 1 {
			writeError(w, http.StatusBadRequest, "invalid_limit", "limit attend un entier positif")
			return
		}
		limit = min(v, sitemapMaxLimit)
	}
	offset := 0
	if raw := q.Get("offset"); raw != "" {
		v, err := strconv.Atoi(raw)
		if err != nil || v < 0 {
			writeError(w, http.StatusBadRequest, "invalid_offset", "offset attend un entier positif ou nul")
			return
		}
		offset = v
	}
	entries, err := h.store.ListSitemap(r.Context(), limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	// Page pleine → il y a (probablement) une suite ; pas de COUNT global.
	var next *int
	if len(entries) == limit {
		v := offset + limit
		next = &v
	}
	writeJSON(w, http.StatusOK, map[string]any{"trails": entries, "nextOffset": next})
}
