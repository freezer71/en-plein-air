-- +goose Up
-- Zones où le bivouac est interdit ou réglementé (cœurs de parcs nationaux,
-- réserves naturelles, réserves biologiques, réserves de chasse, arrêtés de
-- protection de biotope). Périmètres importés depuis le WFS public de la
-- Géoplateforme IGN (couches PatriNat/INPN) par cmd/import-zones ; les règles
-- des parcs nationaux sont curées à la main dans internal/zones/regles.go.
-- Aucun statut « autorisé » n'existe : hors zone, l'app affiche « pas
-- d'interdiction nationale connue » (les arrêtés municipaux n'ont pas de base
-- nationale exploitable).

CREATE TABLE zones_bivouac (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Identifiant national INPN (FR3600183…), clé d'upsert de l'import avec
    -- le type : les identifiants ne sont uniques que par famille de couche
    -- chez PatriNat (les cœurs de parcs sont en FR33…, les adhésions en FR34…,
    -- mais rien ne garantit l'absence de collision entre familles).
    id_mnhn         text NOT NULL,
    type            text NOT NULL CHECK (type IN
        ('pn_coeur', 'pn_adhesion', 'rnn', 'rnr', 'rnc', 'rb', 'rncfs', 'apb')),
    statut          text NOT NULL CHECK (statut IN ('interdit', 'reglemente', 'info')),
    nom_site        text NOT NULL,
    -- Résumé FR de la règle applicable (curé pour les parcs nationaux,
    -- défaut par type de zone sinon) — affiché tel quel dans les apps.
    regle           text NOT NULL,
    url_officielle  text,  -- règlement officiel (parcs curés)
    url_fiche       text,  -- fiche INPN de l'espace protégé
    operateur       text,
    -- Zone (partiellement) marine chez PatriNat ; conservé pour pouvoir
    -- filtrer plus tard sans ré-import.
    marin           boolean NOT NULL DEFAULT false,
    -- Géométrie exacte (croisement ST_Intersects avec les tracés) et version
    -- simplifiée ~50 m calculée à l'import (couche carte servie en GeoJSON).
    geom            geometry(MultiPolygon, 4326) NOT NULL,
    geom_simplified geometry(MultiPolygon, 4326) NOT NULL,
    imported_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id_mnhn, type)
);
-- geom : accélère ST_Intersects (verdict fiche sentier) ;
-- geom_simplified : filtre && du bbox (couche carte).
CREATE INDEX zones_bivouac_geom_idx ON zones_bivouac USING gist (geom);
CREATE INDEX zones_bivouac_geom_simplified_idx ON zones_bivouac USING gist (geom_simplified);

-- +goose Down
DROP TABLE zones_bivouac;
