BEGIN;

-- Apply only after backing up installations that used the withdrawn 014 migration.
DROP TABLE IF EXISTS vph.external_disease_surveillance RESTRICT;

COMMIT;
