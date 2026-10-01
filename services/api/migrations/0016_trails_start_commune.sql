-- +goose Up
-- Commune du point de départ (contours ADMIN EXPRESS de l'IGN),
-- renseignée par cmd/backfill-communes : contexte géographique des fiches
-- (titre, résumé, données structurées). NULL = pas encore géocodé, ou départ
-- hors de France.
ALTER TABLE trails
    ADD COLUMN start_commune          text,
    ADD COLUMN start_departement_code text;

-- +goose Down
ALTER TABLE trails
    DROP COLUMN start_commune,
    DROP COLUMN start_departement_code;
