-- +goose Up
-- Boucle : départ et arrivée du tracé à moins de 500 m l'un de l'autre, sur
-- la géométrie fusionnée (ST_LineMerge, seul moyen fiable d'obtenir un unique
-- point de départ/arrivée sur un MultiLineString). Colonne générée STORED
-- (recalculée automatiquement à chaque écriture de `geom`, y compris via
-- ON CONFLICT) : pas de code applicatif à maintenir sur les 3 sites
-- d'écriture (import OSM, trace admin/GPX). ST_LineMerge, ST_StartPoint,
-- ST_EndPoint et ST_DistanceSphere sont IMMUTABLE (vérifié sur
-- imresamu/postgis:17-3.5), condition requise pour une colonne générée.
-- Seuil 500 m mesuré sur les 4 045 sentiers réels : médiane des écarts
-- départ/arrivée à 0 m, p75 ≈ 288 m — au-delà, l'écart se creuse nettement
-- (tracés linéaires). COALESCE à false : un MultiLineString qui ne fusionne
-- pas en une seule ligne (tronçons disjoints) n'a pas de point de
-- départ/arrivée unique (ST_StartPoint renvoie alors NULL) ; ce n'est pas
-- une boucle. Limitation v1 assumée : un aller-retour pur est classé boucle.
ALTER TABLE trails ADD COLUMN is_loop boolean GENERATED ALWAYS AS (
    COALESCE(
        ST_DistanceSphere(
            ST_StartPoint(ST_LineMerge(geom)),
            ST_EndPoint(ST_LineMerge(geom))
        ) <= 500,
        false
    )
) STORED NOT NULL;

-- +goose Down
ALTER TABLE trails DROP COLUMN is_loop;
