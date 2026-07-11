-- +goose Up
-- Schéma v0 : extensions, comptes, et première table métier (trails).
-- Le reste du schéma (bivouac, plans, outings, shares…) arrive par
-- migrations dédiées aux jalons suivants.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Comptes (auth maison : email/mdp + identités OAuth Apple/Google).
CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text NOT NULL UNIQUE,
    display_name  text NOT NULL DEFAULT '',
    created_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz
);

CREATE TABLE credentials (
    user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    -- Hachage argon2id encodé (jamais le mot de passe).
    password_hash text NOT NULL,
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE oauth_identities (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider    text NOT NULL CHECK (provider IN ('apple', 'google')),
    -- Identifiant stable côté fournisseur (sub du token d'identité).
    subject     text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, subject)
);

CREATE TABLE refresh_tokens (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- Hachage SHA-256 du token opaque ; le token en clair ne quitte jamais le client.
    token_hash   bytea NOT NULL UNIQUE,
    device_name  text NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    revoked_at   timestamptz,
    -- Rotation : chaque refresh remplace le token ; garder la filiation
    -- permet de détecter la réutilisation d'un token déjà tourné.
    replaced_by  uuid REFERENCES refresh_tokens(id)
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

-- Preuves de consentement RGPD (art. 7), versionnées.
CREATE TABLE consents (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        text NOT NULL, -- ex. 'live_tracking', 'marketing_emails'
    version     text NOT NULL, -- version du texte accepté
    granted_at  timestamptz NOT NULL DEFAULT now(),
    revoked_at  timestamptz
);
CREATE INDEX consents_user_idx ON consents (user_id);

-- Sentiers importés d'OpenStreetMap puis enrichis (pipeline).
CREATE TABLE trails (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    osm_relation_id   bigint UNIQUE,
    slug              text NOT NULL UNIQUE,
    name              text NOT NULL,
    ref               text, -- ex. « GR 20 »
    geom              geometry(MultiLineString, 4326) NOT NULL,
    geom_simplified   geometry(MultiLineString, 4326) NOT NULL,
    length_m          integer NOT NULL,
    ascent_m          integer,
    descent_m         integer,
    duration_est_min  integer,
    effort_level      smallint CHECK (effort_level BETWEEN 1 AND 5),
    technicity_level  smallint CHECK (technicity_level BETWEEN 1 AND 5),
    risk_level        smallint CHECK (risk_level BETWEEN 1 AND 5),
    elevation_profile jsonb,
    osm_timestamp     timestamptz,
    imported_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trails_geom_idx ON trails USING gist (geom_simplified);
CREATE INDEX trails_name_trgm_idx ON trails USING gin (name gin_trgm_ops);

-- Sentiers sauvegardés par un utilisateur.
CREATE TABLE saved_trails (
    user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trail_id  uuid NOT NULL REFERENCES trails(id) ON DELETE CASCADE,
    saved_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, trail_id)
);

-- +goose Down
DROP TABLE saved_trails;
DROP TABLE trails;
DROP TABLE consents;
DROP TABLE refresh_tokens;
DROP TABLE oauth_identities;
DROP TABLE credentials;
DROP TABLE users;
