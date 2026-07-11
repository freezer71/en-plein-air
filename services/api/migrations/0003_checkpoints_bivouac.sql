-- +goose Up
-- Checkpoints personnels posés par un utilisateur sur un sentier (bivouac,
-- eau, ravitaillement, repos…) et spots bivouac suggérés automatiquement
-- le long du tracé (pente locale faible, distance raisonnable à l'eau).

CREATE TABLE checkpoints (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trail_id    uuid NOT NULL REFERENCES trails(id) ON DELETE CASCADE,
    kind        text NOT NULL CHECK (kind IN
        ('bivouac', 'eau', 'ravitaillement', 'repos', 'vue', 'autre')),
    name        text NOT NULL DEFAULT '',
    geom        geometry(Point, 4326) NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX checkpoints_user_trail_idx ON checkpoints (user_id, trail_id);

CREATE TABLE bivouac_spots (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trail_id      uuid NOT NULL REFERENCES trails(id) ON DELETE CASCADE,
    geom          geometry(Point, 4326) NOT NULL,
    -- Position le long du tracé, et critères retenus (affichés à l'usager).
    along_m       integer NOT NULL,
    elevation_m   integer,
    slope_pct     real,
    water_dist_m  integer, -- NULL si les cours d'eau n'ont pas pu être chargés
    score         real NOT NULL CHECK (score >= 0 AND score <= 1)
);
CREATE INDEX bivouac_spots_trail_idx ON bivouac_spots (trail_id);

-- +goose Down
DROP TABLE bivouac_spots;
DROP TABLE checkpoints;
