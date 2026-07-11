-- +goose Up
-- Trips multi-jours : découpage d'un sentier en étapes journalières.
-- Les étapes sont entièrement dérivées côté client (@epa/core) depuis la
-- géométrie du sentier : on ne stocke que les coupures (distances le long
-- du tracé en mètres, strictement croissantes, longueur days-1) et l'état
-- de la checklist (ids d'items stables définis dans @epa/core).

CREATE TABLE trips (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trail_id      uuid NOT NULL REFERENCES trails(id) ON DELETE CASCADE,
    days          integer NOT NULL CHECK (days BETWEEN 1 AND 30),
    party_size    integer NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 12),
    start_date    date,
    cuts          integer[] NOT NULL DEFAULT '{}',
    checked_items text[] NOT NULL DEFAULT '{}',
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trips_user_idx ON trips (user_id, created_at DESC);

-- +goose Down
DROP TABLE trips;
