BEGIN;

ALTER TABLE vph.doctor_profiles ADD COLUMN IF NOT EXISTS visit_practice_location jsonb;

COMMIT;
