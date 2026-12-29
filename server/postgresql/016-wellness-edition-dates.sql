BEGIN;

ALTER TABLE vph.wellness_articles ADD COLUMN IF NOT EXISTS edition_date date;

COMMIT;
