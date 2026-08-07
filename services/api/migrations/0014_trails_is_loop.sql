-- +goose Up
-- Boucle : départ et arrivée du tracé à moins de 500 m l'un de l'autre.
-- Le tracé est un MultiLineString (parfois plusieurs tronçons non
-- contigus) : ST_LineMerge tente de le réduire à un LineString unique,
-- mais n'y parvient pas toujours (tronçons disjoints) — le résultat reste
-- alors un MultiLineString. Or ST_StartPoint/ST_EndPoint appliqués
-- directement à un MultiLineString sont asymétriques sur cette version de
-- PostGIS : ST_StartPoint renvoie le premier point du premier tronçon,
-- ST_EndPoint renvoie NULL. On ramène donc systématiquement le départ ET
-- l'arrivée à un LineString via ST_GeometryN (1 pour le premier tronçon,
-- ST_NumGeometries pour le dernier) avant d'appeler ST_StartPoint/
-- ST_EndPoint — symétrique, jamais NULL tant que geom a au moins un
-- tronçon (toujours vrai : geom est NOT NULL et jamais vide en pratique).
-- Colonne générée STORED (recalculée automatiquement à chaque écriture de
-- `geom`, y compris via ON CONFLICT) : pas de code applicatif à maintenir
-- sur les 3 sites d'écriture (import OSM, trace admin/GPX). ST_LineMerge,
-- ST_GeometryN, ST_NumGeometries, ST_StartPoint, ST_EndPoint et
-- ST_DistanceSphere sont toutes IMMUTABLE (vérifié sur
-- imresamu/postgis:17-3.5), condition requise pour une colonne générée.
-- Seuil 500 m mesuré sur les 4 045 sentiers réels : médiane des écarts
-- départ/arrivée à 0 m, p75 ≈ 288 m — au-delà, l'écart se creuse nettement
-- (tracés linéaires). COALESCE à false : garde-fou pur pour garantir une
-- colonne NOT NULL (isLoop est un booléen non nullable côté API).
-- Limitation v1 assumée : un aller-retour pur est classé boucle.
ALTER TABLE trails ADD COLUMN is_loop boolean GENERATED ALWAYS AS (
    COALESCE(
        ST_DistanceSphere(
            ST_StartPoint(ST_GeometryN(ST_LineMerge(geom), 1)),
            ST_EndPoint(ST_GeometryN(ST_LineMerge(geom), ST_NumGeometries(ST_LineMerge(geom))))
        ) <= 500,
        false
    )
) STORED NOT NULL;

-- +goose Down
ALTER TABLE trails DROP COLUMN is_loop;
