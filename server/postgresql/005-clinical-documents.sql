BEGIN;

CREATE TABLE IF NOT EXISTS vph.prescriptions (
    id text PRIMARY KEY,
    appointment_id text NOT NULL REFERENCES vph.appointments,
    creation_key uuid NOT NULL,
    medications jsonb NOT NULL CHECK (jsonb_typeof(medications) = 'array' AND jsonb_array_length(medications) BETWEEN 1 AND 12),
    notes text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'revoked')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    issued_at timestamptz,
    revoked_at timestamptz,
    revocation_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (appointment_id, creation_key),
    CHECK ((status = 'draft' AND issued_at IS NULL AND revoked_at IS NULL AND revocation_reason IS NULL)
        OR (status = 'issued' AND issued_at IS NOT NULL AND revoked_at IS NULL AND revocation_reason IS NULL)
        OR (status = 'revoked' AND issued_at IS NOT NULL AND revoked_at IS NOT NULL AND revocation_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS prescriptions_appointment_history ON vph.prescriptions (appointment_id, created_at DESC, id);

CREATE TABLE IF NOT EXISTS vph.lab_orders (
    id text PRIMARY KEY,
    appointment_id text NOT NULL REFERENCES vph.appointments,
    creation_key uuid NOT NULL,
    test_name text NOT NULL,
    instructions text NOT NULL DEFAULT '',
    result text,
    status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered', 'result-draft', 'released')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    released_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (appointment_id, creation_key),
    CHECK ((status = 'ordered' AND result IS NULL AND released_at IS NULL)
        OR (status = 'result-draft' AND result IS NOT NULL AND released_at IS NULL)
        OR (status = 'released' AND result IS NOT NULL AND released_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS lab_order_appointment_history ON vph.lab_orders (appointment_id, created_at DESC, id);

COMMIT;
