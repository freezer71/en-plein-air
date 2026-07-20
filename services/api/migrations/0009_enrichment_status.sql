-- +goose Up
-- Statut de l'enrichissement Overpass (points d'eau, bivouacs) d'un sentier.
-- L'import GPX répond désormais 201 immédiatement et enrichit en tâche de
-- fond : `pending` le temps du calcul, puis `done` ou `failed`. Le client
-- affiche « recherche en cours » tant que `pending`, et propose « Recalculer »
-- si `failed`. Défaut `done` : catalogue et traces existantes inchangés.
ALTER TABLE trails
    ADD COLUMN enrichment_status text NOT NULL DEFAULT 'done'
        CHECK (enrichment_status IN ('pending', 'done', 'failed'));

-- +goose Down
ALTER TABLE trails DROP COLUMN enrichment_status;
