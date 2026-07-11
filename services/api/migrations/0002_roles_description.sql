-- +goose Up
-- Rôles utilisateurs (interface d'administration) et description des sentiers.

ALTER TABLE users
    ADD COLUMN role text NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'admin'));

ALTER TABLE trails
    ADD COLUMN description text NOT NULL DEFAULT '';

-- Les sentiers créés par un administrateur n'ont pas d'identifiant OSM.
COMMENT ON COLUMN trails.osm_relation_id IS
    'NULL pour les sentiers créés manuellement par un administrateur';

-- +goose Down
ALTER TABLE trails DROP COLUMN description;
ALTER TABLE users DROP COLUMN role;
