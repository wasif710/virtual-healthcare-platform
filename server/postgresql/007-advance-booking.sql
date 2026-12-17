BEGIN;
ALTER TABLE vph.appointments ADD COLUMN IF NOT EXISTS booking_state text NOT NULL DEFAULT 'confirmed'
    CHECK (booking_state IN ('confirmed', 'held', 'expired'));
ALTER TABLE vph.appointments ADD COLUMN IF NOT EXISTS hold_expires_at timestamptz;
ALTER TABLE vph.appointments ADD COLUMN IF NOT EXISTS fee_at_booking_minor integer CHECK (fee_at_booking_minor > 0);
DROP INDEX IF EXISTS vph.one_active_booking_per_slot;
CREATE UNIQUE INDEX one_active_booking_per_slot ON vph.appointments (slot_id)
    WHERE cancelled_at IS NULL AND booking_state = 'confirmed';
CREATE INDEX IF NOT EXISTS appointment_checkout_holds ON vph.appointments (slot_id, hold_expires_at)
    WHERE booking_state = 'held' AND cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS patient_doctor_booking ON vph.appointments (patient_id, doctor_id) WHERE cancelled_at IS NULL;

CREATE TABLE IF NOT EXISTS vph.appointment_reschedules (
    appointment_id text PRIMARY KEY REFERENCES vph.appointments,
    original_slot_id text NOT NULL REFERENCES vph.consultation_slots,
    requested_slot_id text NOT NULL REFERENCES vph.consultation_slots,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    requested_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz,
    CHECK (original_slot_id <> requested_slot_id)
);

CREATE TABLE IF NOT EXISTS vph.payment_reviews (
    appointment_id text NOT NULL REFERENCES vph.appointments,
    kind text NOT NULL CHECK (kind IN ('late-payment','dispute','refund')),
    reason text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    review_note text, reviewed_by text REFERENCES vph.users, reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (appointment_id, kind)
);

CREATE OR REPLACE VIEW vph.appointment_history AS
    SELECT a.id, a.doctor_id, a.patient_id, a.slot_id, a.booked_at,
           s.starts_at, s.ends_at, s.mode,
           CASE WHEN a.cancelled_at IS NOT NULL THEN 'cancelled'
                ELSE coalesce(c.status, 'scheduled') END AS status,
           a.cancelled_at, c.started_at, c.completed_at, c.no_show_at
      FROM vph.appointments a
      JOIN vph.consultation_slots s ON s.id = a.slot_id
      LEFT JOIN vph.consultations c ON c.appointment_id = a.id
     WHERE a.booking_state = 'confirmed';
COMMIT;
