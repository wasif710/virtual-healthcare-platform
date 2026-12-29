# VHP software requirements specification

## Scope and roles

VHP is a local committee demonstration for fictional healthcare workflows. Patients manage their own cases, bookings, symptoms, clinical documents, payments and care history. Approved doctors manage availability and assigned care. Administrators manage access and applications, manage simulated emergencies and wellness, and view aggregate reports and audit history. Administrative access alone gives no access to private clinical records.

## Functional requirements

Insurance was intentionally retired from the application. The billing scope covers appointment and home visit payments, payment history, and payment reviews.

| Area | Expected behavior |
| --- | --- |
| Accounts and approvals | Preserve account identifiers, password hashes, roles and status in PostgreSQL. Require a valid session. Suspension invalidates the session. Pending doctor applicants are hidden from discovery. |
| Scheduling and care | Publish bookable availability, prevent concurrent participant overlap, record cancellations and no-shows, and preserve consultation and home-visit history. Case sharing requires explicit patient consent. |
| Consultations and Zoom | The assigned doctor starts and completes care. The booked patient and assigned doctor can exchange messages during an online consultation and read the saved conversation after completion. A free unstarted consultation expires automatically after the grace period. A paid unstarted consultation stays in the doctor's queue for no-show review. Started calls remain available. Provider cleanup is retried. |
| Clinical documents | The treating doctor creates and issues prescriptions. The patient requests a lab collection time and the ordering doctor confirms it. Only the ordering doctor records a result, attaches a draft PDF and releases it. Patients see released results and PDFs. |
| Pharmacy | The committee demo simulates fulfillment for issued prescriptions. Patients request and track fulfillment. Administrators progress the request using its reference and status. Revocation cancels an open request. External pharmacy API integration is pending. |
| Billing | Collect appointment fees and completed home visit fees in PKR through Safepay Sandbox. Show the home visit fee before the request, preserve that fee, and list both types of payment in the patient's private history. Authenticate the reporter and match stored tracker, merchant, amount and currency before persisting a confirmed payment. Reuse the tracker on eligible retries. |
| Reports | Show patient appointment and consultation history, doctors seen, and doctor counts by patient. Count six or more completed consultations with the same doctor as repeat care. Exclude scheduled, cancelled and no-show records from completed totals. Use Monday-start weeks and calendar months in Asia/Karachi. Admin trends include empty periods and the current partial period. Pending payment review counts link to the operations queue. |
| Emergency services | Provide public emergency contacts and nearby hospital lookup by city or with optional browser location. Signed-in patients can record and follow a VHP assistance simulation. Administrators choose a simulated unit and manage its response stages. |
| Supporting care | Provide guided rule-based symptom assessment, follow-ups, and editorially reviewed wellness articles for signed-in readers. Show Emergency Help as soon as a configured warning sign is selected. Limit same-day recommendations to bookable slots in the current Pakistan calendar day. Preserve provenance and redact individual data in the disease heatmap. |

## Release acceptance

Use an isolated PostgreSQL-only application and fictional fixtures. Verify permitted and denied paths at the API and role navigation in the browser. Confirm the complete test evidence in [the verification report](TEST-REPORT.md) and use [the committee checklist](DEMO-GUIDE.md) for the presentation.

Provider-delivered Safepay failure requires a reachable HTTPS test endpoint. Video media inside a Zoom call and public deployment are separate live checks. Emergency dispatch is simulated. Automatic appointment confirmations, reminders and status notifications in the proposal are pending. Current appointment statuses are available in the application.
