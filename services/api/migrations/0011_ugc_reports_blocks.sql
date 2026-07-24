-- +goose Up
-- Kit « contenu généré par les utilisateurs » exigé par l'App Store
-- (guideline 1.2) dès lors qu'une trace publiée devient visible de tous :
-- signalement d'un contenu, et masquage de tous les contenus d'un auteur.

-- Signalements. reporter_id est NULL pour un anonyme — le catalogue étant
-- consultable sans compte, le signalement doit l'être aussi. reporter_key porte
-- alors une empreinte salée de l'IP, jamais l'IP en clair (minimisation RGPD) ;
-- pour un utilisateur connecté, c'est « u:<uuid> ».
CREATE TABLE trail_reports (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trail_id     uuid NOT NULL REFERENCES trails(id) ON DELETE CASCADE,
    reporter_id  uuid REFERENCES users(id) ON DELETE SET NULL,
    reporter_key text NOT NULL,
    reason       text NOT NULL CHECK (reason IN
        ('contenu_inapproprie', 'danger', 'droits', 'spam', 'autre')),
    comment      text NOT NULL DEFAULT '',
    status       text NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'resolved', 'rejected')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    resolved_at  timestamptz
);

-- Un seul signalement OUVERT par (sentier, émetteur) : l'insertion fait
-- ON CONFLICT DO NOTHING sur cet index, ce qui rend l'endpoint idempotent
-- sans révéler à l'émetteur qu'il a déjà signalé.
CREATE UNIQUE INDEX trail_reports_open_dedup_idx
    ON trail_reports (trail_id, reporter_key) WHERE status = 'open';

-- File de modération : les signalements ouverts d'abord, plus récents en tête.
CREATE INDEX trail_reports_status_idx ON trail_reports (status, created_at DESC);

-- Fenêtre anti-spam par émetteur (même esprit que le throttle des codes de
-- vérification côté auth).
CREATE INDEX trail_reports_reporter_recent_idx
    ON trail_reports (reporter_key, created_at DESC);

-- Masquage par auteur : l'utilisateur ne veut plus voir les sentiers publiés
-- par cet auteur (catalogue, fiche, favoris).
CREATE TABLE author_blocks (
    user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, blocked_owner_id),
    -- Se masquer soi-même ferait disparaître ses propres traces de son app.
    CHECK (user_id <> blocked_owner_id)
);

-- La clé primaire couvre le filtrage par user_id ; l'index inverse sert la
-- cascade de suppression de compte.
CREATE INDEX author_blocks_blocked_idx ON author_blocks (blocked_owner_id);

-- +goose Down
DROP TABLE author_blocks;
DROP TABLE trail_reports;
