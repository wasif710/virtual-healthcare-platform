BEGIN;

CREATE TABLE IF NOT EXISTS vph.account_mfa (
  user_id text PRIMARY KEY REFERENCES vph.users(id) ON DELETE CASCADE,
  secret_ciphertext text NOT NULL,
  last_counter bigint NOT NULL CHECK (last_counter >= 0),
  recovery_hashes text[] NOT NULL
);

ALTER TABLE vph.doctor_profiles
  ADD COLUMN IF NOT EXISTS profile_edit_version integer NOT NULL DEFAULT 1 CHECK (profile_edit_version >= 1);

COMMIT;
