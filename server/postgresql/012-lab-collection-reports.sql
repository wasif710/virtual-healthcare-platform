BEGIN;

ALTER TABLE vph.lab_orders
  ADD COLUMN IF NOT EXISTS collection_at timestamptz,
  ADD COLUMN IF NOT EXISTS collection_status text NOT NULL DEFAULT 'unbooked'
    CHECK (collection_status IN ('unbooked', 'requested', 'confirmed', 'declined', 'cancelled'));

CREATE TABLE IF NOT EXISTS vph.lab_reports (
  order_id text PRIMARY KEY REFERENCES vph.lab_orders(id) ON DELETE CASCADE,
  pdf bytea NOT NULL CHECK (octet_length(pdf) BETWEEN 1 AND 5242880),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
