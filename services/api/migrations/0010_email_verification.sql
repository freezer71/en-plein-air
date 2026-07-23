-- +goose Up
-- Vérification d'email à l'inscription : un code à 6 chiffres envoyé par email
-- doit être saisi avant que le compte ne délivre des tokens. Les comptes déjà
-- existants sont considérés vérifiés (backfill) pour ne pas les bloquer.

ALTER TABLE users ADD COLUMN email_verified boolean NOT NULL DEFAULT false;

-- Backfill : tous les comptes présents à la migration sont grandfathered comme
-- vérifiés (dont le compte de démo Apple). Seules les inscriptions ultérieures
-- démarrent à false.
UPDATE users SET email_verified = true;

-- Codes de vérification d'email à usage unique. Le code en clair n'est jamais
-- stocké : seule son empreinte SHA-256 l'est (comme refresh_tokens).
CREATE TABLE email_verification_codes (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash    bytea NOT NULL,
    attempts     integer NOT NULL DEFAULT 0,
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    consumed_at  timestamptz
);
CREATE INDEX email_verification_codes_user_idx ON email_verification_codes (user_id);

-- +goose Down
DROP TABLE email_verification_codes;
ALTER TABLE users DROP COLUMN email_verified;
