BEGIN;

CREATE TABLE IF NOT EXISTS vph.consultation_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id text NOT NULL REFERENCES vph.appointments(id) ON DELETE CASCADE,
  sender_id text NOT NULL REFERENCES vph.users(id) ON DELETE CASCADE,
  client_message_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (appointment_id, sender_id, client_message_id)
);

CREATE INDEX IF NOT EXISTS consultation_messages_history
  ON vph.consultation_messages (appointment_id, id DESC);

COMMIT;
