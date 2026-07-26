package zones

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PgStore persiste les zones réglementaires dans Postgres/PostGIS.
type PgStore struct {
	pool *pgxpool.Pool
}

func NewPgStore(pool *pgxpool.Pool) *PgStore { return &PgStore{pool: pool} }

// BBox est une emprise WGS84, dans l'ordre GeoJSON/MapLibre (lng puis lat).
type BBox struct {
	MinLng, MinLat, MaxLng, MaxLat float64
}

// MapFeature est une zone prête à assembler en Feature GeoJSON pour la couche
// carte : la géométrie sort de PostGIS déjà sérialisée.
type MapFeature struct {
	ID            string
	Type          TypeZone
	Statut        Statut
	NomSite       string
	Regle         string
	URLOfficielle *string
	URLFiche      *string
	Geometry      json.RawMessage
}

// maxMapFeatures plafonne une réponse carte. Le tri par aire décroissante
// fait sauter les micro-zones en dernier : sur un bbox admissible (≤ 4 deg²)
// le plafond n'est en pratique jamais atteint, c'est un garde-fou.
const maxMapFeatures = 500

// FeaturesByBBox retourne les zones simplifiées croisant l'emprise, plus
// grandes d'abord. ST_AsGeoJSON à 5 décimales (~1 m) : la couche est
// décorative, la précision juridique reste dans geom.
func (s *PgStore) FeaturesByBBox(ctx context.Context, b BBox) ([]MapFeature, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT z.id, z.type, z.statut, z.nom_site, z.regle,
			z.url_officielle, z.url_fiche,
			ST_AsGeoJSON(z.geom_simplified, 5)
		FROM zones_bivouac z
		WHERE z.geom_simplified && ST_MakeEnvelope($1, $2, $3, $4, 4326)
		ORDER BY ST_Area(z.geom_simplified) DESC, z.id
		LIMIT $5`,
		b.MinLng, b.MinLat, b.MaxLng, b.MaxLat, maxMapFeatures)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	features := []MapFeature{}
	for rows.Next() {
		var f MapFeature
		var geom []byte
		if err := rows.Scan(&f.ID, &f.Type, &f.Statut, &f.NomSite, &f.Regle,
			&f.URLOfficielle, &f.URLFiche, &geom); err != nil {
			return nil, err
		}
		f.Geometry = json.RawMessage(geom)
		features = append(features, f)
	}
	return features, rows.Err()
}

// ZonesForTrail retourne les zones croisant le tracé exact du sentier, les
// plus restrictives d'abord. Même visibilité que GET /trails/{slug} : public,
// ou propriétaire authentifié pour une trace privée.
func (s *PgStore) ZonesForTrail(ctx context.Context, slug, viewerID string) ([]Zone, error) {
	// Lookup séparé pour distinguer « sentier introuvable » (404) d'un
	// sentier qui ne croise simplement aucune zone (verdict « aucune »).
	var one int
	err := s.pool.QueryRow(ctx, `
		SELECT 1 FROM trails t
		WHERE t.slug = $1 AND t.deleted_at IS NULL
		  AND (t.visibility = 'public' OR t.owner_id = NULLIF($2, '')::uuid)`,
		slug, viewerID).Scan(&one)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrTrailNotFound
	}
	if err != nil {
		return nil, err
	}

	// Croisement sur les géométries COMPLÈTES des deux côtés : à ~50 m de
	// tolérance, les versions simplifiées créeraient des faux positifs le
	// long des limites de réserves — inacceptable sur un sujet réglementaire.
	rows, err := s.pool.Query(ctx, `
		SELECT z.id, z.type, z.statut, z.nom_site, z.regle, z.url_officielle, z.url_fiche
		FROM zones_bivouac z
		JOIN trails t ON ST_Intersects(t.geom, z.geom)
		WHERE t.slug = $1 AND t.deleted_at IS NULL
		  AND (t.visibility = 'public' OR t.owner_id = NULLIF($2, '')::uuid)
		ORDER BY CASE z.statut WHEN 'interdit' THEN 0 WHEN 'reglemente' THEN 1 ELSE 2 END,
			z.nom_site, z.id`,
		slug, viewerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	zones := []Zone{}
	for rows.Next() {
		var z Zone
		if err := rows.Scan(&z.ID, &z.Type, &z.Statut, &z.NomSite, &z.Regle,
			&z.URLOfficielle, &z.URLFiche); err != nil {
			return nil, err
		}
		zones = append(zones, z)
	}
	return zones, rows.Err()
}

// ZoneUpsert est une zone classée, prête à insérer : la géométrie est le
// GeoJSON amont brut, validé et normalisé par PostGIS à l'insertion.
type ZoneUpsert struct {
	IDMnhn        string
	Type          TypeZone
	Statut        Statut
	NomSite       string
	Regle         string
	URLOfficielle string // vide → NULL
	URLFiche      string // vide → NULL
	Operateur     string // vide → NULL
	Marin         bool
	Geometry      json.RawMessage
}

// ReplaceLayer remplace transactionnellement toutes les zones d'un type :
// upsert de chaque entité amont puis suppression de celles qui ont disparu.
// À n'appeler que si le fetch amont a réussi — c'est ce qui garantit qu'une
// indisponibilité passagère du WFS n'efface jamais les zones déjà stockées
// (même principe que le backfill des POI).
func (s *PgStore) ReplaceLayer(ctx context.Context, t TypeZone, zs []ZoneUpsert) (upserted int, deleted int64, err error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback(ctx)

	keep := make([]string, 0, len(zs))
	for _, z := range zs {
		// La sous-requête normalise l'amont en deux temps : geom exacte
		// (MakeValid indispensable, les couches PatriNat charrient des
		// auto-intersections) puis version simplifiée ~50 m pour la carte,
		// avec repli sur l'exacte si la simplification vide un micro-polygone.
		// CollectionExtract(…, 3) ne garde que le surfacique : une entité
		// dégénérée (point, ligne) devient vide et le WHERE l'écarte.
		tag, execErr := tx.Exec(ctx, `
			INSERT INTO zones_bivouac (id_mnhn, type, statut, nom_site, regle,
				url_officielle, url_fiche, operateur, marin, geom, geom_simplified)
			SELECT $1, $2, $3, $4, $5, NULLIF($6, ''), NULLIF($7, ''), NULLIF($8, ''), $9,
				g.exacte,
				CASE WHEN g.simple IS NULL OR ST_IsEmpty(g.simple) THEN g.exacte ELSE g.simple END
			FROM (
				SELECT brut.exacte,
					ST_Multi(ST_CollectionExtract(ST_MakeValid(
						ST_SimplifyPreserveTopology(brut.exacte, 0.0005)), 3)) AS simple
				FROM (
					SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(
						ST_GeomFromGeoJSON($10::text)), 3)) AS exacte
				) brut
			) g
			WHERE g.exacte IS NOT NULL AND NOT ST_IsEmpty(g.exacte)
			ON CONFLICT (id_mnhn, type) DO UPDATE SET
				statut = EXCLUDED.statut, nom_site = EXCLUDED.nom_site,
				regle = EXCLUDED.regle, url_officielle = EXCLUDED.url_officielle,
				url_fiche = EXCLUDED.url_fiche, operateur = EXCLUDED.operateur,
				marin = EXCLUDED.marin, geom = EXCLUDED.geom,
				geom_simplified = EXCLUDED.geom_simplified, imported_at = now()`,
			z.IDMnhn, z.Type, z.Statut, z.NomSite, z.Regle,
			z.URLOfficielle, z.URLFiche, z.Operateur, z.Marin, string(z.Geometry))
		if execErr != nil {
			return 0, 0, fmt.Errorf("upsert %s %s : %w", z.Type, z.IDMnhn, execErr)
		}
		if tag.RowsAffected() > 0 {
			upserted++
			keep = append(keep, z.IDMnhn)
		}
	}

	tag, err := tx.Exec(ctx, `
		DELETE FROM zones_bivouac WHERE type = $1 AND NOT (id_mnhn = ANY($2))`,
		t, keep)
	if err != nil {
		return 0, 0, fmt.Errorf("purge %s : %w", t, err)
	}
	deleted = tag.RowsAffected()

	return upserted, deleted, tx.Commit(ctx)
}
