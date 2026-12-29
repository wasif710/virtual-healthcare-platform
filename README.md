# Virtual Healthcare Platform (VHP)

VHP is a final-year project that demonstrates patient, approved-doctor and administrator workflows using fictional healthcare data. Patients can arrange care, track their records and review outcomes in one account. Doctors manage their schedule and assigned care. Administrators handle approvals and service oversight.

## Implemented modules

| Module | What the application supports |
| --- | --- |
| Accounts and access | Registration, profile management, session authentication, MFA and role-specific workspaces |
| Doctor onboarding and discovery | Professional applications, administrator approval and specialist search |
| Availability and appointments | Publish slots, book online or in-person appointments and prevent scheduling conflicts |
| Consultations | Start and complete consultations, join Zoom for online visits and use consultation chat |
| Personal health records | Health profiles, cases and consent-based sharing |
| Symptom assessment | Guided rules, warning signs and bookable doctor recommendations |
| Home visits | Doctor matching, requests, scheduling, rescheduling and oversight |
| Follow-up care | Doctor-issued plans and patient follow-up history |
| Prescriptions and pharmacy | Issue prescriptions and track simulated pharmacy fulfillment |
| Laboratory | Order tests, arrange collection and release results and PDFs |
| Billing | Safepay Sandbox checkout, payment history and administrator reviews |
| Emergency assistance | Public emergency help and simulated dispatch |
| Wellness and disease surveillance | Reviewed wellness articles, aggregate heatmaps and trends |

Role-specific dashboards provide appointment history, operational reporting and administrator audit logs. Insurance was intentionally retired from the application.

## Stack and prerequisites

- React, Vite, Bootstrap, Leaflet and Recharts in `client/`
- Node.js 24, Express, Zod, Argon2 and PostgreSQL-backed sessions in `server/`
- PostgreSQL 17, with SQL migrations in `server/postgresql/`
- Optional server-side Zoom and Safepay Sandbox credentials for the corresponding provider workflows

## Install and start

1. Create an empty PostgreSQL database. Apply the [fresh-install migration sequence](server/postgresql/README.md#fresh-install-migration-sequence), including migration `016`.
2. Copy `server/.env.example` to `server/.env`. Set `DATABASE_URL`, generate a private 64-character hexadecimal `SESSION_SECRET`, and configure the browser origin as described in the [installation guide](INSTALL-FINAL.md). For an existing installation, retain its private configuration and data and apply only pending migrations.
3. From the repository root, run `npm --prefix server ci` and `npm --prefix client ci`.
4. Run `npm --prefix client run dev` from the root, or run `Start-VHP.ps1` from PowerShell. Open [the local app](http://localhost:5173) and verify [API health](http://127.0.0.1:5000/api/health).

For same-origin deployment, build the client with `npm --prefix client run build`, set `SERVE_CLIENT=true`, and start the API with `npm --prefix server start`. Configure HTTPS, the production origin and trusted proxy settings using the [deployment guide](docs/DEPLOYMENT.md).

## Test and demonstrate

```sh
npm --prefix server test
npm --prefix server run test:integration
npm --prefix client run lint
npm --prefix client run build
npm --prefix server audit
npm --prefix client audit
```

Set `TEST_DATABASE_URL` for the integration suite to a PostgreSQL connection whose role can create a disposable database. The suite creates and removes its own uniquely named database. For a UI walkthrough, initialize a separate `vhp_demo_<label>` database and use the [fictional committee seed and demo guide](docs/DEMO-GUIDE.md). The [verification report](docs/TEST-REPORT.md) records the tested workflows and provider limits.

## Limitations

The symptom checker provides guided information. Emergency dispatch and pharmacy fulfillment are simulations, and lab results are recorded in the application by the ordering doctor. Billing uses Safepay Sandbox. Online consultations require Zoom configuration. Live provider acceptance and public application deployment are separate from the repository submission.

[Installation](INSTALL-FINAL.md) · [Database setup](server/postgresql/README.md) · [Requirements](docs/SRS.md) · [Software design](docs/SDD.md)
