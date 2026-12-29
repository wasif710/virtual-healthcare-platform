# Install or update VHP

1. Install Node.js 24 and PostgreSQL 17. Create an empty database and follow the [fresh-install migration sequence](server/postgresql/README.md#fresh-install-migration-sequence), including `016`. For an existing installation, back up the database and apply only pending migrations.
2. Copy `server/.env.example` to `server/.env` for a new installation. Set the PostgreSQL connection in `DATABASE_URL`. Generate `SESSION_SECRET` with the command in the example and keep it private. Development accepts `http://localhost:5173`, `http://127.0.0.1:5173` and `http://vhp.localhost:5173`. For production, set `CLIENT_ORIGIN` to the deployed HTTPS origin. For updates, retain the existing private configuration.
3. Run `npm --prefix server ci` and `npm --prefix client ci` from the repository root.
4. Run `npm --prefix client run dev` from the root, or run `Start-VHP.ps1` from PowerShell. The dev launcher starts or reuses the backend. The default ports are 5000 for Express and 5173 for Vite.

Open [the local app](http://localhost:5173). Confirm HTTP 200 from [health](http://127.0.0.1:5000/api/health) and [PostgreSQL health](http://127.0.0.1:5000/api/health/postgres). For online bookings and payments, configure the server-only Zoom and Safepay Sandbox settings in the example. See [Deployment](docs/DEPLOYMENT.md).

## Verify the installation

- From the repository root, run `npm --prefix server test`, `npm --prefix client run lint` and `npm --prefix client run build`.
- Set `TEST_DATABASE_URL` in the shell to a PostgreSQL connection with database creation permission, then run `npm --prefix server run test:integration`. The suite applies the fresh schema and removes only its own disposable database.
- For same-origin serving, build the client first, set `SERVE_CLIENT=true`, and run `npm --prefix server start`. Open the app through the API host and refresh a direct route such as `/appointments`. A signed-out visitor should be directed to login by the app.

## Disposable committee data

Create a fresh local PostgreSQL database named `vhp_demo_<label>`, apply the fresh schema, and set `DEMO_DATABASE_URL` to that database in your local shell. Set `VHP_DEMO_PASSWORD` to a disposable password of 12–17 characters. Run `npm run seed:demo` from `server`. The seed requires an initialized database with no accounts.

Run `npm run seed:demo -- --dry-run` to verify the fixtures against the schema and roll back the transaction.

Use that password with `patient1@vph-demo.example`, `doctor1@vph-demo.example` or `admin@vph-demo.example`. To sign in via the UI, configure an isolated backend to use the demo database. See the [committee walkthrough](docs/DEMO-GUIDE.md).

## Local administrator password reset

From `server`, run `node scripts/reset-password.js` in an interactive terminal. Verify the configured `DATABASE_URL` and the account shown in the prompt before entering the confirmation. The utility displays the generated password and invalidates that account’s existing sessions.

