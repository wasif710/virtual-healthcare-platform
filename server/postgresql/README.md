# VHP PostgreSQL core migration

**Local cutover status (5 December 2026).** The legacy MongoDB database `virtual_healthcare` was retired after explicit approval, archive restore verification, and PostgreSQL-only restart testing. The verified backup and `vph_previous` are retained. The MongoDB import and parity steps below are historical or apply to an isolated restored source. See the [verification report](../../docs/TEST-REPORT.md#legacy-database-retirement).

This patch adds the core PostgreSQL schema and a local development import for the VHP version previously shared as FYP.zip. The schema covers accounts, doctor profiles, sessions, consultation slots, bookings, cancellations, consultations, Zoom cleanup jobs, and home visits. It includes SQL views for appointment history, completed services, repeat patients, and weekly and monthly completed visits in Pakistan time.

## Set up the development database

1. In pgAdmin, connect to PostgreSQL 17. Right-click **Databases** and select **Create → Database**. Name it `vph_dev`.
2. Open a Query Tool connected to **vph_dev** and run the [fresh-install migration sequence](#fresh-install-migration-sequence). Use a database role that can install `btree_gist` for the core schema.
3. Check the database and schema with the following query. Expect `vph_dev` and `vph.users`.

```sql
SELECT current_database(), to_regclass('vph.users') AS users_table;
```

## Historical MongoDB import and parity tools

The original MongoDB import, refresh and parity utilities are in the separate legacy recovery archive. Follow its README to overlay their original paths and install Mongoose in an isolated recovery copy. The application and current tests use the PostgreSQL-only submission lockfile.

### Dry run the historical MongoDB import

1. Copy this `postgresql` folder into the existing VHP `server` directory. Keep the local MongoDB connection configured. Use a quiet development database or a restored backup so the source cannot change during the import.
2. Open PowerShell in the isolated recovery copy's `server` directory and install dependencies as described in the archive README.
3. Add `DATABASE_URL` to the existing local `server/.env`, using your own PostgreSQL credentials. Percent-encode any reserved characters in the password portion of the URL.

```dotenv
DATABASE_URL=postgresql://postgres:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:5432/vph_dev
```

4. Run the dry run. It reads the core MongoDB collections, validates inserts against the PostgreSQL schema, prints only table counts, and rolls the inserts back.

```powershell
node .\postgresql\import-core.mjs
```

5. To copy those core records into the empty development database after checking the dry-run counts, run:

```powershell
node .\postgresql\import-core.mjs --apply
```

The script preserves source user and booking identifiers and refuses to rerun against a target with existing users. Existing MongoDB sessions are excluded from import. Apply `004-consultation-reports.sql` for the current repeat-patient rule.

## Verification and follow-through

The original schema and import were tested against PostgreSQL 17.12 using synthetic records. The checks covered dry-run rollback, commit, duplicate import protection, cancelled and no-show history, the 5/6 threshold, Pakistan date boundaries, and overlapping versus adjacent reservations.

## Account storage

The API stores accounts in `vph.users` and sessions in `vph.sessions`. Keep `DATABASE_URL` pointed at the reconciled database. Session and module storage selectors from earlier revisions are obsolete.

The API uses `vph.doctor_profiles` for doctor applications, reviews, effective doctor access, and discovery. Application review appends history in the same update as the decision, and resubmission keeps the profile ID and increments the application version.

Before switching doctor-profile storage, compare IDs, fields, review history, and booking references. On `vph_dev` both stores had one matching profile and all 13 MongoDB slots referenced that PostgreSQL profile. No data refresh was required. Keep MongoDB and `vph_previous` for recovery. After cutover, any new profiles or review decisions are recorded in PostgreSQL. An older backend would require reconciling those changes before accepting profile traffic.

For the initial cutover on `vph_dev`, run `node postgresql/reconcile-account-logins.mjs` from `server` to compare parity and test any targeted last-login updates in a rolled-back transaction. Use `--apply` only during the initial cutover after reviewing the aggregate results and preventing legacy account writes. The script refuses account, credential, or access drift and preserves a more recent PostgreSQL login. Once the new backend accepts account traffic, PostgreSQL is authoritative. Keep MongoDB and the backup schemas for the remaining migration. The legacy MongoDB demo seed scripts do not provision usable accounts for this backend.

## Scheduling and care delivery

The API and expiry worker use the existing PostgreSQL tables for availability, appointments, consultations, home visits, reservations, and the Zoom cleanup queue. PostgreSQL exclusion constraints enforce cross-service reservation overlap. Booking and home-visit changes commit with their reservations. A failed replacement reservation rolls back the reschedule and preserves the prior agreed time. Appointment history and the existing report views read from the same records.

Before reloading an older local backend, run `node postgresql/check-care-parity.mjs` from `server` during a quiet period. It compares identifiers and persisted data in `vph_dev`, prints counts only, and exits nonzero on differences. The verified baseline matched 13 slots, seven appointments, five consultations, two home visits, zero pending Zoom cleanup jobs, and zero active reservations. No schema command or refresh was required. Reload the backend and expiry worker together so that one code version handles care writes. Once PostgreSQL accepts care writes, assess new PostgreSQL activity before falling back to a MongoDB-based version.

## PostgreSQL-only startup and recovery

Configure `DATABASE_URL`, `SESSION_SECRET` and the frontend origin. Start the API with `npm start` from `server`. Confirm that `GET /api/health` and `GET /api/health/postgres` return HTTP 200.

### Fresh-install migration sequence

Apply these files in order to an empty PostgreSQL database. For an existing database, back it up and apply only the pending entries.

1. `001-core.sql`
2. `003-operational.sql`
3. `004-consultation-reports.sql`
4. `005-clinical-documents.sql`
5. `006-billing.sql`
6. `007-advance-booking.sql`
7. `008-account-security.sql`
8. `009-consultation-chat.sql`
9. `010-home-visit-matching.sql`
10. `011-pharmacy-fulfillment.sql`
11. `012-lab-collection-reports.sql`
12. `013-home-visit-billing.sql`
13. `016-wellness-edition-dates.sql`

Migration `016` adds the optional Wellness edition date used for article display and ordering. Publication and review timestamps remain separate.

### Conditional recovery scripts

`002-refresh-schema.sql` is for historical recovery. Use `015-remove-external-disease-surveillance.sql` only for an installation that applied the withdrawn `014` migration, after verifying a PostgreSQL backup and confirming the external surveillance table can be dropped. The fresh-install sequence excludes both recovery scripts.

The existing `vph_dev` already has the operational migration. The dry run of `node postgresql/migrate-operational.mjs` checks counts, source IDs and payloads in a rolled-back transaction. Use it for pre-cutover verification while legacy data and PostgreSQL are quiet. Once PostgreSQL accepts new requests, its records can legitimately diverge from the old snapshot. Preserve both the MongoDB data and `vph_previous`.

If verification fails, pause writes and keep the failed database for diagnosis. Take a PostgreSQL custom-format backup with `pg_dump` using a protected connection configuration. Restore it with `pg_restore` into a separate, empty PostgreSQL recovery database, point an isolated API instance at the recovered copy, and verify the health endpoints, account access and scheduling history before redirecting traffic. Restore a legacy MongoDB backup into a separate MongoDB database for historical recovery. Rolling back to the MongoDB backend after PostgreSQL has accepted writes requires reconciling those writes first. No automated reverse migration is provided.

Run `npm run test:integration` from `server` to verify the real API startup and HTTP workflows with MongoDB unavailable. The PostgreSQL test connection uses `TEST_DATABASE_URL` when provided and falls back to `DATABASE_URL`. Its role must be able to create an isolated database. The suite creates and removes only its uniquely named PostgreSQL test database.

## Committee reporting

### Heatmap seed data

Use a separate local database named `vhp_demo_heatmap` (or `vhp_demo_heatmap_<label>`) and apply the [fresh-install migration sequence](#fresh-install-migration-sequence). In the server environment, set `NODE_ENV=development` and set `HEATMAP_DATABASE_URL` to that database. From `server`, run `npm run seed:heatmap` to create the synthetic dataset, or `npm run cleanup:heatmap` to remove only that seed's records. The seed refuses ordinary development databases and production. Use the dedicated database as `DATABASE_URL` for any backend instance serving the demo.

The seed uses January through April 2025, all six heatmap diseases and all supported cities. Test accounts use `heatmap.patient.0001@vhp-heatmap.example.test` through `heatmap.patient.1200@vhp-heatmap.example.test`, and `heatmap.doctor.0001@vhp-heatmap.example.test` through `heatmap.doctor.0012@vhp-heatmap.example.test`. Their disposable development password is `abcd12345`. Each seeded appointment is an in-person historical fixture with a completed consultation and a linked synthetic disease report.

Doctors can open Care Reports for their appointment history, completed consultation counts per patient, and repeat patients. Repeat patients have at least six completed consultations with the same doctor. A completed home visit counts toward a patient's Doctors Seen report as a separate service. Cancelled, scheduled, and no-show consultations remain visible in appointment history. They are excluded from completed counts.

The consultation charts use the completion timestamp in Asia/Karachi, with the slot end as the fallback for legacy completed records that lack that timestamp. Weeks start on Monday and monthly totals follow calendar months. The charts show up to 12 periods with recorded completions. The report views use the current data, so a newly recorded completion appears on refresh. The migration updates views only.
