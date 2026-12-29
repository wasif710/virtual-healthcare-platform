# VHP software design description

## Runtime and storage

The React application calls same-origin Express JSON routes. PostgreSQL holds accounts, profile approvals, server sessions and operational records. Express serves the built frontend in same-origin mode. Runtime MongoDB access has been removed. Legacy import tools and recovery data are retained separately.

| PostgreSQL objects | Responsibility |
| --- | --- |
| `vph.users`, `vph.sessions`, `vph.doctor_profiles` | Authentication, session state, access version and professional approval |
| `vph.consultation_slots`, `vph.appointments`, `vph.consultations`, `vph.home_visits`, `vph.care_reservations`, `vph.zoom_cleanup` | Schedule, consultation lifecycle and provider cleanup |
| `vph.health_profiles`, `vph.health_cases`, `vph.symptom_assessments`, `vph.follow_up_plans` | Patient records, consent-linked care and guided symptom history |
| `vph.prescriptions`, `vph.lab_orders`, `vph.appointment_payments`, `vph.payment_events` | Clinical document lifecycle and appointment billing |
| `vph.disease_reports`, `vph.emergency_requests`, `vph.wellness_articles`, `vph.admin_audits` | Aggregates, simulation, content management and audit |
| `vph.appointment_history`, `vph.completed_services`, `vph.completed_consultations`, `vph.repeat_patients`, weekly/monthly views | Live relational reporting with Pakistan calendar boundaries |

## Access and transaction flow

Express validates the session and reloads the account state before protected requests. Session versions invalidate suspended or permission-changed sessions. Writes require the configured origin and a session CSRF token. The service layer checks appointment or care ownership. Clinical records follow authorization based on their linked bookings. Scheduling writes and participant reservations commit together, with PostgreSQL enforcing overlapping-range exclusions.

The payment service creates one tracker per appointment and reuses it for eligible retries. A browser return invokes reconciliation. A matching authenticated reporter response determines whether the state can advance to paid. A signed success event also requires reporter confirmation. Repeated status checks preserve an existing paid timestamp and unique payment record. Safepay credentials and the webhook signing secret remain backend-only.

## Setup and recovery

Apply the [fresh-install PostgreSQL migration sequence](../server/postgresql/README.md#fresh-install-migration-sequence) before running the demo seed against an empty demo database. Follow [deployment and operations](DEPLOYMENT.md) for TLS, monitoring, provider configuration and recovery. Keep legacy backups and the PostgreSQL recovery schema outside the application runtime.
