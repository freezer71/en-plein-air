package trails

import (
	"context"
	"errors"
	"net/http"
	"sort"

	"github.com/go-chi/chi/v5"

	"enpleinair/api/internal/auth"
	"enpleinair/api/internal/seed"
)

// TrailPoi est un point d'intérêt proche du tracé : point d'eau (fontaine,
// source, source captée) ou aire de bivouac/camping officielle, issu de la
// BD TOPO IGN.
type TrailPoi struct {
	Kind   string  `json:"kind"` // water | camp
	Lat    float64 `json:"lat"`
	Lng    float64 `json:"lng"`
	AlongM int     `json:"alongM"`
	Name   *string `json:"name,omitempty"`
	// Eau uniquement : typologie BD TOPO (fountain | spring | capturedSpring),
	// absente pour camp et pour les lignes historiques pas encore recalculées.
	Nature *string `json:"nature,omitempty"`
}

// RawPoi est un POI brut renvoyé par le fetcher (avant association au tracé).
type RawPoi struct {
	Kind   string
	Lat    float64
	Lng    float64
	Name   string
	Nature string
}

// PoiFetcher charge les POI eau/bivouac d'une zone.
type PoiFetcher interface {
	Pois(ctx context.Context, minLat, minLng, maxLat, maxLng float64) ([]RawPoi, error)
}

// Distance max entre un POI et le tracé pour être retenu.
const poiMaxDistM = 200

// ComputeTrailPois charge les POI de la zone du tracé et retient ceux à moins
// de 200 m, associés à leur distance le long du tracé, triés du départ vers
// l'arrivée. Best effort : en cas d'échec du fetch, pas de POI — mais l'erreur
// remonte pour que l'appelant puisse la logguer (les échecs du fetcher amont
// étaient invisibles en prod, à l'époque où il s'agissait d'Overpass). Sans
// fetcher ou sans tracé : (nil, nil).
func ComputeTrailPois(ctx context.Context, fetcher PoiFetcher,
	points []seed.Point, dists []float64) ([]TrailPoi, error) {

	if fetcher == nil || len(points) == 0 || len(points) != len(dists) {
		return nil, nil
	}
	minLat, maxLat := points[0].Lat, points[0].Lat
	minLng, maxLng := points[0].Lng, points[0].Lng
	for _, p := range points[1:] {
		minLat, maxLat = min(minLat, p.Lat), max(maxLat, p.Lat)
		minLng, maxLng = min(minLng, p.Lng), max(maxLng, p.Lng)
	}
	// Marge ~300 m autour de l'emprise du tracé.
	const margin = 0.003
	raw, err := fetcher.Pois(ctx, minLat-margin, minLng-margin, maxLat+margin, maxLng+margin)
	if err != nil {
		return nil, err
	}

	out := []TrailPoi{}
	for _, poi := range raw {
		p := seed.Point{Lat: poi.Lat, Lng: poi.Lng}
		best, along := -1.0, 0.0
		for i, tp := range points {
			d := seed.HaversineM(p, tp)
			if best < 0 || d < best {
				best, along = d, dists[i]
			}
		}
		if best < 0 || best > poiMaxDistM {
			continue
		}
		item := TrailPoi{
			Kind:   poi.Kind,
			Lat:    poi.Lat,
			Lng:    poi.Lng,
			AlongM: int(along),
		}
		if poi.Name != "" {
			name := poi.Name
			item.Name = &name
		}
		if poi.Nature != "" {
			n := poi.Nature
			item.Nature = &n
		}
		out = append(out, item)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].AlongM < out[j].AlongM })
	return out, nil
}

// --- Store ---

func (s *PgStore) ListPois(ctx context.Context, slug, viewerID string) ([]TrailPoi, error) {
	if err := s.trailExists(ctx, slug, viewerID); err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT p.kind, ST_Y(p.geom), ST_X(p.geom), p.along_m, p.name, p.nature
		FROM trail_pois p JOIN trails t ON t.id = p.trail_id
		WHERE t.slug = $1
		ORDER BY p.along_m`,
		slug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []TrailPoi{}
	for rows.Next() {
		var p TrailPoi
		if err := rows.Scan(&p.Kind, &p.Lat, &p.Lng, &p.AlongM, &p.Name, &p.Nature); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ReplacePois remplace les POI d'un sentier (recalcul à l'import).
func (s *PgStore) ReplacePois(ctx context.Context, trailID string, pois []TrailPoi) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `DELETE FROM trail_pois WHERE trail_id = $1`, trailID); err != nil {
		return err
	}
	for _, p := range pois {
		if _, err := tx.Exec(ctx, `
			INSERT INTO trail_pois (trail_id, kind, nature, name, geom, along_m)
			VALUES ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326), $7)`,
			trailID, p.Kind, p.Nature, p.Name, p.Lng, p.Lat, p.AlongM); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// --- Handler ---

func (h *Handler) listPois(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := auth.UserIDFromContext(r.Context())
	pois, err := h.store.ListPois(r.Context(), chi.URLParam(r, "slug"), viewerID)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"pois": pois})
}
