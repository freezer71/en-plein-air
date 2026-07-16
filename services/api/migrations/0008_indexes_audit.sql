-- +goose Up
-- Index d'audit (additifs, aucune modification de schéma) :
--   * FK entrantes `trail_id` non indexées : chaque suppression d'un sentier
--     (cascade `owner_id ON DELETE CASCADE`) provoque un scan séquentiel des
--     tables filles pour honorer le `ON DELETE CASCADE` de `trail_id → trails`.
--     Les index composites existants sont menés par `user_id`, inutilisables
--     pour un lookup par `trail_id` ; et pour `saved_trails` la PK
--     `(user_id, trail_id)` a `user_id` en tête.
--   * `refresh_tokens.replaced_by` (auto-référence de filiation) non indexé.
--   * Le tri du listing catalogue (`ORDER BY t.name, t.id`, paginé) ne
--     s'appuie sur aucun btree : l'index GIN pg_trgm sert la recherche, pas le
--     tri. On ajoute un btree partiel cohérent avec le filtre du listing.

CREATE INDEX IF NOT EXISTS saved_trails_trail_idx ON saved_trails (trail_id);
CREATE INDEX IF NOT EXISTS trips_trail_idx ON trips (trail_id);
CREATE INDEX IF NOT EXISTS checkpoints_trail_idx ON checkpoints (trail_id);

CREATE INDEX IF NOT EXISTS refresh_tokens_replaced_by_idx
    ON refresh_tokens (replaced_by);

CREATE INDEX IF NOT EXISTS trails_name_id_idx
    ON trails (name, id) WHERE deleted_at IS NULL;

-- +goose Down
DROP INDEX IF EXISTS trails_name_id_idx;
DROP INDEX IF EXISTS refresh_tokens_replaced_by_idx;
DROP INDEX IF EXISTS checkpoints_trail_idx;
DROP INDEX IF EXISTS trips_trail_idx;
DROP INDEX IF EXISTS saved_trails_trail_idx;
