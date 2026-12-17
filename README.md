# Virtual Healthcare Platform (VHP)

React and Express application with PostgreSQL storage, patient care, approved-doctor professional access, and an Administrator workspace.

Start with [Install or update](INSTALL-FINAL.md) and [PostgreSQL setup and recovery](server/postgresql/README.md). Existing installations should preserve their server `.env` and data while updating the application source.

Existing installations use the PostgreSQL database `vph_dev` and schema `vph`. These identifiers are referenced by the local configuration, migration scripts and backups.

## Included fixes

- Symptom results use calm routine/review cards, focused emergency titles and optional self-reported cancer context with Oncology recommendations. Clinical urgency is retained.

- Approved, active specialists with genuinely bookable slots appear in symptom recommendations, including doctors whose access comes from their approved profile.
- Doctor and patient appointments share an atomic scheduling guard with home visits. Overlapping availability is rejected, including concurrent requests and visits spanning midnight.
- Home visits expire when their booking window passes. Doctors can cancel or propose another time; rescheduling retains the agreed appointment until the patient confirms.
- Consultations use the scheduled end plus a 10-minute start grace period. Unstarted appointments become **Consultation not started**; calls already started continue. Doctor Zoom access unlocks after the app Start action.
- Cancelled, completed and expired Zoom meetings retain durable cleanup work and retry provider failures.
- Disease heatmap comparisons require at least three distinct patients in each published month. Synthetic demo groups remain labelled.
- Production supports trusted HTTPS proxies, secure session cookies and serving the built React application with deep-link refresh support.

## Guides

- [PostgreSQL setup and update](server/postgresql/README.md)
- [Synthetic committee demo](docs/DEMO-GUIDE.md)
- [Deployment and schedule recovery](docs/DEPLOYMENT.md)
- [Test evidence and remaining live checks](docs/TEST-REPORT.md)
- [Software requirements](docs/SRS.md)
- [Software design](docs/SDD.md)

Prescriptions, lab orders and results, and internal VHP insurance review are available in their role-specific workspaces. Appointment checkout uses Safepay Sandbox. See the [sandbox setup](docs/DEPLOYMENT.md#safepay-sandbox-and-vhp-insurance-review). The symptom checker uses guided rules.
