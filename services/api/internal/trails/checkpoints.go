package trails

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"enpleinair/api/internal/auth"
)

// CheckpointKinds : les actions standard qu'un randonneur épingle sur son
// sentier. Doit rester aligné avec le CHECK de la table checkpoints.
var CheckpointKinds = map[string]bool{
	"bivouac": true, "eau": true, "ravitaillement": true,
	"repos": true, "vue": true, "autre": true,
}

// Checkpoint est un point personnel posé par un utilisateur sur un sentier.
type Checkpoint struct {
	ID        string    `json:"id"`
	Kind      string    `json:"kind"`
	Name      string    `json:"name"`
	Lat       float64   `json:"lat"`
	Lng       float64   `json:"lng"`
	CreatedAt time.Time `json:"createdAt"`
}

// BivouacSpot est un emplacement suggéré automatiquement le long du tracé.
type BivouacSpot struct {
	Lat        float64  `json:"lat"`
	Lng        float64  `json:"lng"`
	AlongM     int      `json:"alongM"`
	ElevationM *int     `json:"elevationM,omitempty"`
	SlopePct   *float64 `json:"slopePct,omitempty"`
	WaterDistM *int     `json:"waterDistM,omitempty"`
	Score      float64  `json:"score"`
	// Reglemente : l'emplacement tombe dans une zone où le bivouac est
	// réglementé (toléré sous conditions — cœur de parc, APB…). Posé à la
	// lecture par croisement avec zones_bivouac, jamais stocké ; les
	// emplacements en zone interdite ne sont, eux, jamais servis.
	Reglemente bool `json:"reglemente,omitempty"`
}

// --- Store ---

func (s *PgStore) ListCheckpoints(ctx context.Context, userID, slug string) ([]Checkpoint, error) {
	// L'utilisateur authentifié est le viewer : il voit les checkpoints d'un
	// sentier public ou de sa propre trace privée.
	if err := s.trailExists(ctx, slug, userID); err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT c.id, c.kind, c.name, ST_Y(c.geom), ST_X(c.geom), c.created_at
		FROM checkpoints c JOIN trails t ON t.id = c.trail_id
		WHERE c.user_id = $1 AND t.slug = $2
		ORDER BY c.created_at`,
		userID, slug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Checkpoint{}
	for rows.Next() {
		var c Checkpoint
		if err := rows.Scan(&c.ID, &c.Kind, &c.Name, &c.Lat, &c.Lng, &c.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *PgStore) CreateCheckpoint(ctx context.Context, userID, slug, kind, name string, lat, lng float64) (Checkpoint, error) {
	c := Checkpoint{Kind: kind, Name: name, Lat: lat, Lng: lng}
	err := s.pool.QueryRow(ctx, `
		INSERT INTO checkpoints (user_id, trail_id, kind, name, geom)
		SELECT $1, t.id, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326)
		FROM trails t
		WHERE t.slug = $6 AND t.deleted_at IS NULL
		  AND (t.visibility = 'public' OR t.owner_id = $1)
		RETURNING id, created_at`,
		userID, kind, name, lng, lat, slug,
	).Scan(&c.ID, &c.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Checkpoint{}, ErrNotFound
	}
	if err != nil {
		return Checkpoint{}, err
	}
	return c, nil
}

// DeleteCheckpoint supprime un checkpoint appartenant à l'utilisateur ;
// ErrNotFound sinon (y compris s'il appartient à quelqu'un d'autre).
func (s *PgStore) DeleteCheckpoint(ctx context.Context, userID, checkpointID string) error {
	tag, err := s.pool.Exec(ctx,
		`DELETE FROM checkpoints WHERE id = $1 AND user_id = $2`,
		checkpointID, userID)
	if isInvalidUUID(err) {
		// Un checkpointID malformé n'est pas une erreur interne : introuvable.
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *PgStore) ListBivouacSpots(ctx context.Context, slug, viewerID string) ([]BivouacSpot, error) {
	if err := s.trailExists(ctx, slug, viewerID); err != nil {
		return nil, err
	}
	// Croisement avec les zones réglementaires : suggérer un bivouac dans une
	// réserve serait une faute — les spots en zone « interdit » sont écartés,
	// ceux en zone « reglemente » sont marqués (toléré sous conditions). Fait
	// à la lecture, pas au calcul : toujours juste après un ré-import de zones.
	rows, err := s.pool.Query(ctx, `
		SELECT ST_Y(b.geom), ST_X(b.geom), b.along_m, b.elevation_m,
			b.slope_pct, b.water_dist_m, b.score,
			EXISTS (SELECT 1 FROM zones_bivouac z
				WHERE z.statut = 'reglemente' AND ST_Intersects(z.geom, b.geom))
		FROM bivouac_spots b JOIN trails t ON t.id = b.trail_id
		WHERE t.slug = $1
		  AND NOT EXISTS (SELECT 1 FROM zones_bivouac z
			WHERE z.statut = 'interdit' AND ST_Intersects(z.geom, b.geom))
		ORDER BY b.along_m`,
		slug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []BivouacSpot{}
	for rows.Next() {
		var b BivouacSpot
		if err := rows.Scan(&b.Lat, &b.Lng, &b.AlongM, &b.ElevationM,
			&b.SlopePct, &b.WaterDistM, &b.Score, &b.Reglemente); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// ReplaceBivouacSpots remplace les suggestions d'un sentier (recalcul).
func (s *PgStore) ReplaceBivouacSpots(ctx context.Context, trailID string, spots []BivouacSpot) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `DELETE FROM bivouac_spots WHERE trail_id = $1`, trailID); err != nil {
		return err
	}
	for _, b := range spots {
		if _, err := tx.Exec(ctx, `
			INSERT INTO bivouac_spots (trail_id, geom, along_m, elevation_m, slope_pct, water_dist_m, score)
			VALUES ($1, ST_SetSRID(ST_MakePoint($2, $3), 4326), $4, $5, $6, $7, $8)`,
			trailID, b.Lng, b.Lat, b.AlongM, b.ElevationM, b.SlopePct, b.WaterDistM, b.Score); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// trailExists sert de garde de visibilité : un sentier privé n'existe, du point
// de vue de viewerID (chaîne vide = anonyme), que s'il en est le propriétaire.
func (s *PgStore) trailExists(ctx context.Context, slug, viewerID string) error {
	var exists bool
	if err := s.pool.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM trails
			WHERE slug = $1 AND deleted_at IS NULL
			  AND (visibility = 'public' OR owner_id = NULLIF($2, '')::uuid))`,
		slug, viewerID,
	).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return ErrNotFound
	}
	return nil
}

// --- Handlers ---

func (h *Handler) listBivouacSpots(w http.ResponseWriter, r *http.Request) {
	viewerID, _ := auth.UserIDFromContext(r.Context())
	spots, err := h.store.ListBivouacSpots(r.Context(), chi.URLParam(r, "slug"), viewerID)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"spots": spots})
}

func (h *Handler) listCheckpoints(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	list, err := h.store.ListCheckpoints(r.Context(), userID, chi.URLParam(r, "slug"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"checkpoints": list})
}

func (h *Handler) createCheckpoint(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	var req struct {
		Kind string  `json:"kind"`
		Name string  `json:"name"`
		Lat  float64 `json:"lat"`
		Lng  float64 `json:"lng"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "malformed_json", "corps JSON invalide")
		return
	}
	if !CheckpointKinds[req.Kind] {
		writeError(w, http.StatusBadRequest, "invalid_kind",
			"kind attendu : bivouac, eau, ravitaillement, repos, vue ou autre")
		return
	}
	if req.Lat < -90 || req.Lat > 90 || req.Lng < -180 || req.Lng > 180 {
		writeError(w, http.StatusBadRequest, "invalid_coordinates", "coordonnées invalides")
		return
	}
	created, err := h.store.CreateCheckpoint(r.Context(), userID,
		chi.URLParam(r, "slug"), req.Kind, req.Name, req.Lat, req.Lng)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "sentier introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *Handler) deleteCheckpoint(w http.ResponseWriter, r *http.Request) {
	userID, _ := auth.UserIDFromContext(r.Context())
	err := h.store.DeleteCheckpoint(r.Context(), userID, chi.URLParam(r, "checkpointID"))
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "not_found", "checkpoint introuvable")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "erreur interne")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
