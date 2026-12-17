BEGIN;

CREATE TABLE IF NOT EXISTS vph.pharmacy_requests (
  prescription_id text PRIMARY KEY REFERENCES vph.prescriptions(id),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'preparing', 'fulfilled', 'rejected', 'cancelled')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  requested_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  events jsonb NOT NULL CHECK (jsonb_typeof(events) = 'array')
);

CREATE INDEX IF NOT EXISTS pharmacy_requests_queue ON vph.pharmacy_requests (status, requested_at, prescription_id);

COMMIT;
