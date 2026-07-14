-- +goose Up
-- Traces GPX importées par un utilisateur, privées (visibles de lui seul).
-- Table dédiée et distincte du catalogue `trails` : l'isolation est garantie
-- par construction — aucune requête publique du catalogue ne touche ces lignes.
-- Le pipeline d'enrichissement est le même que l'import admin (dénivelé,
-- durée, effort, profil altimétrique) ; les suggestions de bivouac et les POI
-- eau/camp sont calculés à l'import et stockés inline en jsonb (au format API
-- BivouacSpot / TrailPoi), renvoyés directement dans le détail.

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
    deleted_at        timestamptz          -- soft delete
);
CREATE INDEX user_trails_user_idx ON user_trails (user_id, created_at DESC);

-- +goose Down
DROP TABLE user_trails;
