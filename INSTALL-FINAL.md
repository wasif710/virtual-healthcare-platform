# Install or update VHP

1. Install Node.js 24 and PostgreSQL. Follow the [PostgreSQL migration order](server/postgresql/README.md#postgresql-only-startup-and-recovery). For an existing installation, back up the database and apply only pending migrations.
2. For a new installation, copy `server/.env.example` to `server/.env`. Set the PostgreSQL URL, session secret and client origin. For updates, preserve the existing private configuration.
3. From `server`, run `npm ci`, `npm test` and `npm run test:integration`. The integration suite creates and removes a disposable database. Its PostgreSQL role needs database creation permission.
4. From `client`, run `npm ci`, `npm run lint`, `npm run build` and `npm run dev`. The dev launcher starts or reuses the backend.

Open [the local app](http://localhost:5173). Confirm HTTP 200 from [health](http://127.0.0.1:5000/api/health) and [PostgreSQL health](http://127.0.0.1:5000/api/health/postgres). For online bookings and payments, configure the server-only Zoom and Safepay Sandbox settings in the example. See [Deployment](docs/DEPLOYMENT.md).

## Disposable committee data

Create a fresh local PostgreSQL database named `vhp_demo_<label>`, apply the fresh schema, and set `DEMO_DATABASE_URL` to that database in your local shell. Set `VHP_DEMO_PASSWORD` to a disposable password of 12–17 characters. Run `npm run seed:demo` from `server`. The seed requires an initialized database with no accounts.

Run `npm run seed:demo -- --dry-run` to verify the fixtures against the schema and roll back the transaction.

Use that password with `patient1@vph-demo.example`, `doctor1@vph-demo.example` or `admin@vph-demo.example`. To sign in via the UI, configure an isolated backend to use the demo database. See the [committee walkthrough](docs/DEMO-GUIDE.md).

## Local administrator password reset

From `server`, run `node scripts/reset-password.js` in an interactive terminal. Verify the configured `DATABASE_URL` and the account shown in the prompt before entering the confirmation. The utility displays the generated password and invalidates that account’s existing sessions.

