BEGIN;

ALTER TABLE vph.home_visits ADD COLUMN IF NOT EXISTS fee_minor integer NOT NULL DEFAULT 0
  CHECK (fee_minor BETWEEN 0 AND 10000000);

ALTER TABLE vph.appointment_payments ALTER COLUMN appointment_id DROP NOT NULL;
ALTER TABLE vph.appointment_payments ADD COLUMN IF NOT EXISTS home_visit_id text UNIQUE REFERENCES vph.home_visits(id);
ALTER TABLE vph.appointment_payments DROP CONSTRAINT IF EXISTS payment_one_service;
ALTER TABLE vph.appointment_payments ADD CONSTRAINT payment_one_service
  CHECK (num_nonnulls(appointment_id, home_visit_id)=1);

COMMIT;
