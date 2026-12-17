# Deployment and operations

Build the client (`npm ci`, `npm run build`) and install server dependencies with `npm ci --omit=dev`. Configure a backed-up PostgreSQL database and a private server `.env`. For a fresh database, follow the [PostgreSQL setup and recovery instructions](../server/postgresql/README.md).

## Same-origin HTTPS deployment

Example settings for an HTTPS reverse proxy running on the same machine:

```dotenv
NODE_ENV=production
PORT=5000
HOST=127.0.0.1
CLIENT_ORIGIN=https://your-domain.example
TRUST_PROXY=loopback
SERVE_CLIENT=true
```

Replace the example domain and set `DATABASE_URL`, `SESSION_SECRET` and the Zoom settings. Start with `npm start` under your process supervisor. Terminate TLS at the reverse proxy. Proxy requests to `http://127.0.0.1:5000` and overwrite `X-Forwarded-Proto` with the actual connection scheme. Preserve the Host header and configure forwarded client addresses according to your proxy topology.

For a cloud load balancer, set HOST and TRUST_PROXY to the binding and explicit trusted source subnets required by that topology. Broad `TRUST_PROXY=true`, numeric hop counts and catch-all CIDRs are rejected. Restrict direct access to the backend port. Production `CLIENT_ORIGIN` must be an exact HTTPS origin, without a trailing slash. Serving UI and API from the same HTTPS origin is the documented deployment path.

`SERVE_CLIENT=true` requires `client/dist/index.html` to exist. React deep links return the built UI. Unknown `/api` routes return JSON 404. Use `/api/health` to monitor PostgreSQL connectivity.

## Account security

Apply `server/postgresql/008-account-security.sql` before starting the updated backend. Existing users can enable authenticator-based two-step verification from their account settings using their current password. Save the single-use recovery codes shown during enrollment. Enabling or disabling two-step verification replaces the current session and invalidates other sessions.

Use a stable 64-character hexadecimal `MFA_ENCRYPTION_KEY` in production. Local environments can derive the encryption key from `SESSION_SECRET`. Retain the effective key with secure deployment backups. Changing it after enrollment prevents existing authenticator secrets from being decrypted.

## Consultation and Zoom lifecycle

Apply `server/postgresql/009-consultation-chat.sql` before starting the backend. Online chat is available to the booked patient and assigned doctor during the consultation. Messages are saved in PostgreSQL and the history is read-only after completion. The chat refreshes every five seconds while the latest messages are open.

The server rejects starting before the slot and at or after its end plus 10 minutes. The doctor must use the app Start action to unlock its Zoom URL. An in-progress consultation stays available after the cutoff. The expiry worker polls every five seconds; API reads also finalize eligible expired bookings. Normal UI timing can close access immediately at the cutoff, while persistent status catches up through a request or worker pass.

Zoom cleanup work survives cancellation/completion and retries failed provider calls with bounded backoff. Expired appointments hide URLs even when Zoom is unavailable. The external provider deletion is asynchronous: a previously copied external link cannot be guaranteed revoked exactly at the cutoff during an outage. Monitor cleanup failures and verify real provider behavior before using the platform beyond the demo.

## Home-visit matching

Apply `server/postgresql/010-home-visit-matching.sql` before starting the backend. Approved doctors can save an optional practice location in their professional profile. Patients can enter the visit city and preferred times, then grant browser location permission to find and select the closest eligible doctor. VHP ranks straight-line distances from practice locations and excludes doctors with a recorded conflict across every preferred time. The doctor confirms a preferred time or proposes another one. City search works without location permission or practice coordinates. VHP uses the rounded patient coordinates for the search and does not save them. The assigned doctor can open directions to the supplied visit address in Google Maps.

## Scheduling recovery

PostgreSQL stores the active scheduling records and participant reservations. After an interrupted request, use `npm run schedule:check` for a read-only comparison of expected and stored reservations. The [PostgreSQL cutover notes](../server/postgresql/README.md) describe recovery.

Home-visit rescheduling keeps the old agreed appointment reserved until patient confirmation. Cancellation and completion release its hold; expired unstarted visits are finalized by the lifecycle worker. Started visits remain in progress until the doctor completes them.

## Pharmacy fulfillment simulation

Apply `server/postgresql/011-pharmacy-fulfillment.sql` before starting the backend. From an issued prescription, the patient can submit one simulated fulfillment request and track it in My Prescriptions. The administrator workspace uses the request reference and status. The treating doctor can see the status on the prescription. Revoking an active prescription cancels outstanding fulfillment in the same transaction. A finished simulation stays in history. External pharmacy API integration is pending a selected provider and test environment.

## Laboratory collection and reports

Apply `server/postgresql/012-lab-collection-reports.sql` before starting the backend. The patient requests a sample collection time in My Lab Orders. The ordering doctor confirms or declines it and may attach a PDF of up to 5 MB after saving a text result draft. Reports are stored in PostgreSQL and delivered as authenticated downloads. The patient receives the PDF when the ordering doctor releases the result. The committee workflow runs inside VHP. External lab scheduling and report delivery await a provider and its test environment.

The PDF validation checks the file type, size and signature markers. The server delivers the file as an attachment. Production handling of real reports still requires a malware-scanning decision. See [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

## Safepay sandbox and VHP insurance review

Set the sandbox merchant API key and secret in the backend environment as `SAFEPAY_SANDBOX_API_KEY` and `SAFEPAY_SANDBOX_SECRET_KEY`. Hosted checkout returns to the configured `CLIENT_ORIGIN`. The appointment fee comes from PostgreSQL and is sent in PKR minor units. The API uses Safepay's sandbox hosts for all payment calls.

A patient opens Payment & Insurance from their own appointment. VHP stores one checkout tracker per appointment, verifies the tracker with Safepay when checking status, and records each authenticated webhook event once. To test provider-delivered failures, configure a Safepay Sandbox endpoint for `/api/payments/safepay/webhook` and put the endpoint's shared secret in `SAFEPAY_SANDBOX_WEBHOOK_SECRET`. The endpoint must be reachable by Safepay through an approved test environment. Keep keys in the backend environment. Use only Safepay's official test instruments and isolated appointments. See [Safepay Express Checkout](https://safepay.alihamas.pk/docs/payments/get-started/express-checkout?platform=web) and [webhook signatures](https://safepay.alihamas.pk/docs/developers/webhooks/verify-hmac-signatures).

Apply `server/postgresql/013-home-visit-billing.sql` before starting the backend. Set `HOME_VISIT_FEE_PKR` to a whole amount in PKR to enable a fee on future requests, or leave the default `0` for free visits. VHP displays the fee before the patient submits the request and stores that amount with the visit. The visit becomes payable when the doctor marks it completed. Home visits use Safepay Sandbox verification and appear alongside appointment payments in the patient's Payment History. The internal VHP insurance review remains linked to appointments.

### Advance payment and rescheduling

Apply `server/postgresql/007-advance-booking.sql` before starting an older target database with the updated backend. Existing confirmed appointments retain their status. Local committee walkthroughs use `vph_dev`, where migration `007` has already been applied.

| Setting | Default | Behavior |
| --- | --- | --- |
| `APPOINTMENT_PAYMENT_HOLD_MINUTES` | 10 | Maximum hold for a paid slot, ending no later than the slot start. |
| `APPOINTMENT_RESCHEDULE_CUTOFF_MINUTES` | 120 | Minimum time before the original slot starts to request a reschedule. |
| `APPOINTMENT_NO_SHOW_GRACE_MINUTES` | 10 | Time after the scheduled end before the assigned doctor can mark a paid consultation as a no-show. |

Use whole minutes from 1 to 1440. The booking service allows one active booking or live hold per patient and doctor. Safepay verification confirms a live paid hold. Expired holds release automatically for other patients, and any verified payment for an expired hold goes to Payment Reviews. A paid booking permits one same-doctor reschedule request. Approval moves the original booking and keeps its receipt. Rejection keeps the original appointment. Administrators record dispute and refund review outcomes. Any provider refund is handled separately.

For sandbox acceptance, verify the reporter-confirmed payment after reload. After cancellation, check the browser feedback and keep the payment pending if the reporter still shows `TRACKER_STARTED`. Eligible retries reuse the same tracker. Test provider-delivered failure when the approved HTTPS test endpoint is available. An insurance decision in the app is an internal VHP decision with an administrative audit trail.

| Integration | Verification |
| --- | --- |
| Zoom | Test-account authorization, disposable meeting creation, guest-link response and provider deletion were verified in Phase 2. The local HTTP regression suite simulates transport. |
| Safepay | Live sandbox success, paid persistence, cancellation return and same-tracker retry passed. The provider-delivered failure event is pending. The automated suite covers simulated signed failure and replay. |
| OpenStreetMap | The official tile endpoint returned a PNG for a public sample tile. The heatmap API was tested with fictional aggregates and suppresses small groups. |
| Google Maps | The public search URL returned HTTP 200 for a sample city. VHP uses an outbound map link. |
| Browser geolocation | Optional and permission-based. The city search remains available when location is unavailable. |
| Insurance | Internal VHP workflow verified through the API and review screen. |

## Before go-live

Check TLS, secrets, backups, database monitoring, real Zoom creation/start/cleanup and the role-specific desktop/mobile screens. No deployment was performed as part of this release.
