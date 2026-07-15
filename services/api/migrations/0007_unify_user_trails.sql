-- +goose Up
-- Fusion des traces GPX importées dans le catalogue `trails`.
--
-- Jusqu'ici les traces vivaient dans une table dédiée `user_trails`, ce qui les
-- coupait de toute la mécanique du catalogue (guidage, trips, checkpoints,
-- favoris) — verrouillée par des FK `→ trails(id)` et la résolution par `slug`.
-- On les rapatrie donc dans `trails`, distinguées par `owner_id` (NULL = OSM/
-- admin, non-NULL = trace d'un utilisateur) et `visibility` (`private` par
-- défaut à l'import, `public` si l'utilisateur publie). Une trace importée
-- devient alors un sentier à part entière.

ALTER TABLE trails
    ADD COLUMN owner_id   uuid REFERENCES users(id) ON DELETE CASCADE,
    ADD COLUMN visibility text NOT NULL DEFAULT 'public'
        CHECK (visibility IN ('public', 'private')),
    ADD COLUMN deleted_at timestamptz;  -- soft delete (repris de user_trails)

-- Index partiel : ne cible que les traces possédées (liste « Mes traces »).
CREATE INDEX trails_owner_idx ON trails (owner_id) WHERE owner_id IS NOT NULL;

-- Migration des lignes user_trails → trails. On réutilise `ut.id` comme id du
-- sentier : les éventuelles FK entrantes restent stables. Slug dérivé de l'id
-- (unique), geom_simplified calculée comme à l'import manuel.
INSERT INTO trails (id, owner_id, visibility, slug, name, ref, description,
    geom, geom_simplified, length_m, ascent_m, descent_m, duration_est_min,
    effort_level, elevation_profile, deleted_at, imported_at)
SELECT ut.id, ut.user_id, 'private',
    'trace-' || left(replace(ut.id::text, '-', ''), 12),
    ut.name, ut.ref, ut.description,
    ut.geom, ST_SimplifyPreserveTopology(ut.geom, 0.00005),
    ut.length_m, ut.ascent_m, ut.descent_m, ut.duration_est_min,
    ut.effort_level, ut.elevation_profile, ut.deleted_at, ut.created_at
FROM user_trails ut;

-- Éclatement des suggestions de bivouac (jsonb inline) vers la table dédiée.
INSERT INTO bivouac_spots (trail_id, geom, along_m, elevation_m, slope_pct,
    water_dist_m, score)
SELECT ut.id,
    ST_SetSRID(ST_MakePoint((s->>'lng')::float8, (s->>'lat')::float8), 4326),
    (s->>'alongM')::int,
    (s->>'elevationM')::int,
    (s->>'slopePct')::real,
    (s->>'waterDistM')::int,
    (s->>'score')::real
FROM user_trails ut, jsonb_array_elements(ut.bivouac_spots) s;

-- Éclatement des POI eau/camp (jsonb inline) vers la table dédiée.
INSERT INTO trail_pois (trail_id, kind, potable, name, geom, along_m)
SELECT ut.id, s->>'kind', (s->>'potable')::boolean, s->>'name',
    ST_SetSRID(ST_MakePoint((s->>'lng')::float8, (s->>'lat')::float8), 4326),
    (s->>'alongM')::int
FROM user_trails ut, jsonb_array_elements(ut.pois) s;

DROP TABLE user_trails;

-- +goose Down
-- Recrée user_trails et y ramène les traces possédées (spots/POI ré-agrégés en
-- jsonb), puis retire les lignes et colonnes du catalogue.
CREATE TABLE user_trails (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name              text NOT NULL,
    ref               text,
    description       text NOT NULL DEFAULT '',
    geom              geometry(MultiLineString, 4326) NOT NULL,
    length_m          integer NOT NULL,
    ascent_m          integer,
    descent_m         integer,
    duration_est_min  integer,
    effort_level      smallint CHECK (effort_level BETWEEN 1 AND 5),
    elevation_profile jsonb,
    bivouac_spots     jsonb NOT NULL DEFAULT '[]',
    pois              jsonb NOT NULL DEFAULT '[]',
    created_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz
);
CREATE INDEX user_trails_user_idx ON user_trails (user_id, created_at DESC);

INSERT INTO user_trails (id, user_id, name, ref, description, geom, length_m,
    ascent_m, descent_m, duration_est_min, effort_level, elevation_profile,
    bivouac_spots, pois, created_at, deleted_at)
SELECT t.id, t.owner_id, t.name, t.ref, t.description, t.geom, t.length_m,
    t.ascent_m, t.descent_m, t.duration_est_min, t.effort_level,
    t.elevation_profile,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'lat', ST_Y(b.geom), 'lng', ST_X(b.geom), 'alongM', b.along_m,
        'elevationM', b.elevation_m, 'slopePct', b.slope_pct,
        'waterDistM', b.water_dist_m, 'score', b.score))
        FROM bivouac_spots b WHERE b.trail_id = t.id), '[]'),
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'kind', p.kind, 'lat', ST_Y(p.geom), 'lng', ST_X(p.geom),
        'alongM', p.along_m, 'name', p.name, 'potable', p.potable))
        FROM trail_pois p WHERE p.trail_id = t.id), '[]'),
    t.imported_at, t.deleted_at
FROM trails t WHERE t.owner_id IS NOT NULL;

DELETE FROM trails WHERE owner_id IS NOT NULL;

DROP INDEX trails_owner_idx;
ALTER TABLE trails
    DROP COLUMN owner_id,
    DROP COLUMN visibility,
    DROP COLUMN deleted_at;
