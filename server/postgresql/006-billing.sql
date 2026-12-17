BEGIN;

CREATE TABLE IF NOT EXISTS vph.insurance_requests (
    id text PRIMARY KEY,
    appointment_id text NOT NULL UNIQUE REFERENCES vph.appointments,
    plan_name text NOT NULL,
    reference text NOT NULL,
    request_note text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected')),
    review_note text,
    reviewed_by text REFERENCES vph.users,
    reviewed_at timestamptz,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'submitted' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL)
        OR (status <> 'submitted' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_note IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS insurance_review_queue ON vph.insurance_requests (status, created_at, id);

CREATE TABLE IF NOT EXISTS vph.appointment_payments (
    id text PRIMARY KEY,
    appointment_id text NOT NULL UNIQUE REFERENCES vph.appointments,
    amount_minor integer NOT NULL CHECK (amount_minor > 0),
    currency text NOT NULL DEFAULT 'PKR' CHECK (currency = 'PKR'),
    tracker text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','cancelled','expired','reversed')),
    provider_state text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS vph.payment_events (
    event_id text PRIMARY KEY,
    payment_id text NOT NULL REFERENCES vph.appointment_payments,
    event_type text NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
