CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE SCHEMA vph_refresh;

CREATE TABLE vph_refresh.users (
    id text PRIMARY KEY CHECK (id <> ''),
    full_name text NOT NULL,
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
    password_hash text NOT NULL,
    roles text[] NOT NULL DEFAULT ARRAY['user']::text[]
        CHECK (roles @> ARRAY['user']::text[] AND roles <@ ARRAY['user','doctor','admin']::text[]),
    account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','suspended')),
    session_version integer NOT NULL DEFAULT 0 CHECK (session_version >= 0),
    access_version integer NOT NULL DEFAULT 0 CHECK (access_version >= 0),
    access_history jsonb NOT NULL DEFAULT '[]',
    last_login_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vph_refresh.doctor_profiles (
    id text PRIMARY KEY,
    user_id text NOT NULL UNIQUE REFERENCES vph_refresh.users,
    professional_name text NOT NULL,
    registration_number text NOT NULL,
    specialty text NOT NULL,
    qualification text NOT NULL,
    experience_years integer NOT NULL CHECK (experience_years BETWEEN 0 AND 70),
    phone text NOT NULL,
    city text NOT NULL,
    workplace text NOT NULL DEFAULT '',
    biography text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    application_version integer NOT NULL DEFAULT 1 CHECK (application_version >= 1),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    review_history jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, user_id)
);

CREATE UNIQUE INDEX unique_approved_registration
    ON vph_refresh.doctor_profiles (registration_number) WHERE status = 'approved';
CREATE INDEX doctor_review_queue ON vph_refresh.doctor_profiles (status, submitted_at DESC);

CREATE TABLE vph_refresh.sessions (
    sid text PRIMARY KEY,
    sess jsonb NOT NULL,
    expire timestamptz NOT NULL
);
CREATE INDEX session_expiration ON vph_refresh.sessions (expire);

CREATE TABLE vph_refresh.consultation_slots (
    id text PRIMARY KEY,
    doctor_id text NOT NULL REFERENCES vph_refresh.users,
    doctor_profile_id text NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    mode text NOT NULL CHECK (mode IN ('online','in-person')),
    fee_pkr integer NOT NULL CHECK (fee_pkr BETWEEN 0 AND 100000),
    clinic_address text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','booked','withdrawn')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (doctor_profile_id, doctor_id) REFERENCES vph_refresh.doctor_profiles (id, user_id),
    UNIQUE (id, doctor_id),
    UNIQUE (doctor_id, starts_at),
    CHECK (ends_at = starts_at + interval '30 minutes'),
    CHECK (mod(extract(epoch FROM starts_at), 300) = 0),
    CHECK ((mode = 'online' AND clinic_address = '') OR
           (mode = 'in-person' AND btrim(clinic_address) <> '')),
    EXCLUDE USING gist (doctor_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
        WHERE (status IN ('available','booked'))
);

CREATE TABLE vph_refresh.appointments (
    id text PRIMARY KEY,
    slot_id text NOT NULL,
    doctor_id text NOT NULL REFERENCES vph_refresh.users,
    patient_id text NOT NULL REFERENCES vph_refresh.users,
    reason text NOT NULL,
    shared_case jsonb,
    booked_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    cancelled_by text REFERENCES vph_refresh.users,
    cancellation_reason text,
    FOREIGN KEY (slot_id, doctor_id) REFERENCES vph_refresh.consultation_slots (id, doctor_id),
    CHECK (doctor_id <> patient_id),
    CHECK ((cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL) OR
           (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancellation_reason IS NOT NULL))
);
CREATE UNIQUE INDEX one_active_booking_per_slot ON vph_refresh.appointments (slot_id)
    WHERE cancelled_at IS NULL;
CREATE INDEX doctor_appointment_history ON vph_refresh.appointments (doctor_id, patient_id, booked_at DESC);
CREATE INDEX patient_appointment_history ON vph_refresh.appointments (patient_id, booked_at DESC);

CREATE TABLE vph_refresh.consultations (
    appointment_id text PRIMARY KEY REFERENCES vph_refresh.appointments,
    status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','in-progress','completed','no-show')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    started_at timestamptz,
    completed_at timestamptz,
    no_show_at timestamptz,
    recorded_by text REFERENCES vph_refresh.users,
    summary jsonb,
    no_show_reason text NOT NULL DEFAULT '',
    zoom_meeting jsonb
);

CREATE TABLE vph_refresh.zoom_cleanup (
    slot_id text NOT NULL REFERENCES vph_refresh.consultation_slots,
    meeting_id text NOT NULL,
    reason text NOT NULL,
    queued_at timestamptz NOT NULL,
    next_attempt_at timestamptz NOT NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    PRIMARY KEY (slot_id, meeting_id)
);
CREATE INDEX zoom_cleanup_due ON vph_refresh.zoom_cleanup (next_attempt_at);

CREATE TABLE vph_refresh.home_visits (
    id text PRIMARY KEY,
    patient_id text NOT NULL REFERENCES vph_refresh.users,
    doctor_id text REFERENCES vph_refresh.users,
    patient_name text NOT NULL,
    doctor_name text NOT NULL DEFAULT '',
    city text NOT NULL,
    address text NOT NULL,
    contact_phone text NOT NULL,
    reason text NOT NULL,
    preferred_times jsonb NOT NULL DEFAULT '[]'
        CHECK (jsonb_typeof(preferred_times) = 'array' AND jsonb_array_length(preferred_times) <= 3),
    proposed_starts_at timestamptz,
    proposed_ends_at timestamptz,
    scheduled_at timestamptz,
    scheduled_ends_at timestamptz,
    status text NOT NULL DEFAULT 'requested' CHECK (status IN
        ('requested','time_proposed','scheduled','in_progress','completed','cancelled','rejected','expired','assigned','accepted')),
    admin_escalation jsonb,
    admin_oversight jsonb NOT NULL DEFAULT '[]',
    completion_note text NOT NULL DEFAULT '',
    completed_at timestamptz,
    creation_key text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    events jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (patient_id, creation_key),
    CHECK (doctor_id IS DISTINCT FROM patient_id),
    CHECK ((proposed_starts_at IS NULL AND proposed_ends_at IS NULL) OR
           (proposed_starts_at IS NOT NULL AND proposed_ends_at IS NOT NULL AND
            proposed_ends_at = proposed_starts_at + interval '1 hour')),
    CHECK ((scheduled_at IS NULL AND scheduled_ends_at IS NULL) OR
           (scheduled_at IS NOT NULL AND scheduled_ends_at IS NOT NULL AND
            scheduled_ends_at = scheduled_at + interval '1 hour'))
);
CREATE INDEX doctor_home_visit_history ON vph_refresh.home_visits (doctor_id, patient_id, created_at DESC);
CREATE INDEX patient_home_visit_history ON vph_refresh.home_visits (patient_id, created_at DESC);

-- Insert or release both participant reservations in the same transaction as
-- the booking or home visit change. A failed reservation must abort the transaction.
CREATE TABLE vph_refresh.care_reservations (
    participant_id text NOT NULL REFERENCES vph_refresh.users,
    appointment_id text REFERENCES vph_refresh.appointments,
    home_visit_id text REFERENCES vph_refresh.home_visits,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    CHECK (num_nonnulls(appointment_id, home_visit_id) = 1),
    CHECK (ends_at > starts_at),
    UNIQUE (participant_id, appointment_id),
    UNIQUE (participant_id, home_visit_id),
    EXCLUDE USING gist (
        participant_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
    )
);

CREATE VIEW vph_refresh.completed_services AS
    SELECT a.id AS service_id, a.patient_id, a.doctor_id, s.mode AS service_type,
           coalesce(c.completed_at, s.ends_at) AS service_at
      FROM vph_refresh.appointments a
      JOIN vph_refresh.consultations c ON c.appointment_id = a.id
      JOIN vph_refresh.consultation_slots s ON s.id = a.slot_id
     WHERE a.cancelled_at IS NULL AND c.status = 'completed'
    UNION ALL
    SELECT h.id, h.patient_id, h.doctor_id, 'home-visit',
           coalesce(h.completed_at, h.scheduled_ends_at, h.updated_at)
      FROM vph_refresh.home_visits h
     WHERE h.status = 'completed' AND h.doctor_id IS NOT NULL;

CREATE VIEW vph_refresh.repeat_patients AS
    SELECT doctor_id, patient_id, count(*) AS completed_visits
      FROM vph_refresh.completed_services
     GROUP BY doctor_id, patient_id
    HAVING count(*) > 5;

CREATE VIEW vph_refresh.appointment_history AS
    SELECT a.id, a.doctor_id, a.patient_id, a.slot_id, a.booked_at,
           s.starts_at, s.ends_at, s.mode,
           CASE WHEN a.cancelled_at IS NOT NULL THEN 'cancelled'
                ELSE coalesce(c.status, 'scheduled') END AS status,
           a.cancelled_at, c.started_at, c.completed_at, c.no_show_at
      FROM vph_refresh.appointments a
      JOIN vph_refresh.consultation_slots s ON s.id = a.slot_id
      LEFT JOIN vph_refresh.consultations c ON c.appointment_id = a.id;

CREATE VIEW vph_refresh.weekly_completed_services AS
    SELECT doctor_id, date_trunc('week', service_at AT TIME ZONE 'Asia/Karachi')::date AS week_start,
           service_type, count(*) AS completed_visits
      FROM vph_refresh.completed_services
     GROUP BY 1, 2, 3;

CREATE VIEW vph_refresh.monthly_completed_services AS
    SELECT doctor_id, date_trunc('month', service_at AT TIME ZONE 'Asia/Karachi')::date AS month_start,
           service_type, count(*) AS completed_visits
      FROM vph_refresh.completed_services
     GROUP BY 1, 2, 3;

-- Retain records outside the core model for conversion into module-specific tables.
CREATE TABLE vph_refresh.migration_source_documents (
    source_collection text NOT NULL,
    source_id text NOT NULL,
    document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
    PRIMARY KEY (source_collection, source_id)
);
