-- +goose Up
-- Index de service du back-office d'administration (additifs, aucune
-- modification de schéma) :
--   * `GET /admin/users` trie par date d'inscription décroissante et pagine ;
--     `users` n'a jusqu'ici que sa PK et l'unicité de l'email, donc aucun btree
--     ne sert ce tri. Même raisonnement que `trails_name_id_idx` en 0008.
--   * la recherche `q` du même endpoint fait deux ILIKE '%…%' (email puis nom
--     d'affichage) : pg_trgm est déjà installé (0001) et sert déjà
--     `trails.name`. Deux index GIN permettent un BitmapOr des deux ILIKE au
--     lieu d'un scan séquentiel. Rappel : un motif de moins de 3 caractères ne
--     produit aucun trigramme et retombe en scan séquentiel — acceptable.
--   * `trail_reports.reporter_id` est une FK entrante non indexée depuis 0011 :
--     chaque suppression de compte (ON DELETE SET NULL) provoque un scan
--     séquentiel de la table. La suppression administrative d'un compte va
--     rendre ce geste plus fréquent.
-- Rien pour `GET /admin/stats` : ses agrégats sont sans prédicat, aucun index
-- ne les accélère.

CREATE INDEX IF NOT EXISTS users_created_at_idx ON users (created_at DESC, id);

CREATE INDEX IF NOT EXISTS users_email_trgm_idx
    ON users USING gin (email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS users_display_name_trgm_idx
    ON users USING gin (display_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS trail_reports_reporter_idx
    ON trail_reports (reporter_id) WHERE reporter_id IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS trail_reports_reporter_idx;
DROP INDEX IF EXISTS users_display_name_trgm_idx;
DROP INDEX IF EXISTS users_email_trgm_idx;
DROP INDEX IF EXISTS users_created_at_idx;
