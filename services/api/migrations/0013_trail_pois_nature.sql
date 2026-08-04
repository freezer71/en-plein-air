-- +goose Up
-- Bascule des POI eau/camping d'Overpass (OSM) vers la BD TOPO IGN (WFS
-- Géoplateforme) : nature = typologie BD TOPO des points d'eau (fontaine,
-- source, source captée), NULL pour kind=camp et pour les lignes historiques
-- OSM pas encore recalculées. La BD TOPO n'a aucune notion de potabilité :
-- potable n'est plus jamais alimentée mais reste en base pour les lignes
-- historiques. osm_id n'a jamais été alimentée ; l'identifiant BD TOPO
-- (cleabs) n'est pas persisté non plus, la table étant intégralement
-- recalculée à chaque recompute.
ALTER TABLE trail_pois ADD COLUMN nature text
    CHECK (nature IS NULL OR nature IN ('fountain', 'spring', 'capturedSpring'));
ALTER TABLE trail_pois DROP COLUMN osm_id;

-- +goose Down
ALTER TABLE trail_pois DROP COLUMN nature;
ALTER TABLE trail_pois ADD COLUMN osm_id bigint;
