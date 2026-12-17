-- Run after 001-core.sql. Existing operational tables are reused.
CREATE TABLE IF NOT EXISTS vph.health_profiles (
    id text PRIMARY KEY,
    user_id text NOT NULL UNIQUE REFERENCES vph.users,
    date_of_birth text NOT NULL DEFAULT '',
    blood_group text NOT NULL DEFAULT 'unknown',
    allergy_status text NOT NULL DEFAULT 'unknown',
    allergies text[] NOT NULL DEFAULT '{}',
    current_medications text[] NOT NULL DEFAULT '{}',
    existing_conditions text[] NOT NULL DEFAULT '{}',
    emergency_contact jsonb NOT NULL DEFAULT '{}',
    information_source text NOT NULL DEFAULT 'self-reported',
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vph.health_cases (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES vph.users,
    title text NOT NULL,
    description text NOT NULL,
    concern_type text NOT NULL CHECK (concern_type IN ('symptoms','checkup','follow-up','other')),
    symptoms_started_on text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
    clinical_status text NOT NULL DEFAULT 'not-assessed' CHECK (clinical_status IN ('not-assessed','active','resolved')),
    clinical_reviews jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(clinical_reviews) = 'array'),
    information_source text NOT NULL DEFAULT 'self-reported',
    closed_at timestamptz,
    closure_reason text NOT NULL DEFAULT '',
    creation_key text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, creation_key)
);
CREATE INDEX IF NOT EXISTS health_case_history ON vph.health_cases (user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS health_case_activity ON vph.health_cases (user_id, updated_at DESC, id DESC)
    WHERE status = 'open' AND clinical_status <> 'resolved';

CREATE TABLE IF NOT EXISTS vph.symptom_assessments (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES vph.users,
    creation_key text NOT NULL,
    fingerprint text NOT NULL,
    input jsonb NOT NULL,
    result jsonb NOT NULL,
    case_creation_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, creation_key),
    UNIQUE (user_id, case_creation_key)
);
CREATE INDEX IF NOT EXISTS symptom_assessment_history ON vph.symptom_assessments (user_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS vph.admin_audits (
    id text PRIMARY KEY, actor text NOT NULL, actor_name text NOT NULL,
    action text NOT NULL, target text NOT NULL, method text NOT NULL,
    outcome text NOT NULL DEFAULT 'unconfirmed' CHECK (outcome IN ('unconfirmed','succeeded','failed')),
    response_status integer CHECK (response_status BETWEEN 100 AND 599),
    finished_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_outcome_recent ON vph.admin_audits (outcome, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS admin_audit_recent ON vph.admin_audits (created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS vph.disease_reports (
    id text PRIMARY KEY, health_case text UNIQUE NOT NULL, patient text NOT NULL, doctor text NOT NULL,
    slot text NOT NULL, booking_id text NOT NULL, synthetic boolean NOT NULL DEFAULT false,
    disease text NOT NULL, city text NOT NULL,
    reporting_month text NOT NULL CHECK (reporting_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    revisions jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(revisions) = 'array'),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS disease_heatmap_active ON vph.disease_reports (reporting_month, city, disease, patient)
    WHERE status = 'active';

CREATE TABLE IF NOT EXISTS vph.emergency_requests (
    id text PRIMARY KEY, patient text NOT NULL, patient_name text NOT NULL,
    contact_phone text NOT NULL, city text NOT NULL, address text NOT NULL, description text NOT NULL,
    status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','dispatched','arrived','completed','cancelled','rejected')),
    unit_reference text NOT NULL DEFAULT '', unit_busy boolean NOT NULL DEFAULT false,
    simulation boolean NOT NULL DEFAULT true, creation_key text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    events jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(events) = 'array'),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (patient, creation_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS emergency_busy_unit ON vph.emergency_requests (unit_reference) WHERE unit_busy;
CREATE INDEX IF NOT EXISTS emergency_patient_history ON vph.emergency_requests (patient, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS emergency_status_history ON vph.emergency_requests (status, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS vph.follow_up_plans (
    id text PRIMARY KEY, doctor text NOT NULL, patient text NOT NULL, slot text NOT NULL, booking_id text NOT NULL,
    consultation_at timestamptz NOT NULL, case_title text NOT NULL DEFAULT '', review_at timestamptz NOT NULL,
    instructions text NOT NULL, status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','completed','cancelled')),
    completion_note text NOT NULL DEFAULT '', finalized_at timestamptz,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    events jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(events) = 'array'),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT follow_up_unique_booking UNIQUE (slot, booking_id)
);
CREATE INDEX IF NOT EXISTS follow_up_doctor_review ON vph.follow_up_plans (doctor, status, review_at);
CREATE INDEX IF NOT EXISTS follow_up_patient_review ON vph.follow_up_plans (patient, status, review_at);

CREATE TABLE IF NOT EXISTS vph.wellness_articles (
    id text PRIMARY KEY, title text NOT NULL, summary text NOT NULL, body text NOT NULL,
    category text NOT NULL CHECK (category IN ('nutrition','exercise','sleep','mental-wellbeing','preventive-care','general')),
    source_title text NOT NULL DEFAULT '', source_url text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
    reviewed_at timestamptz, reviewed_by text, published_at timestamptz,
    created_by text NOT NULL, updated_by text NOT NULL, creation_key text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (created_by, creation_key)
);
CREATE INDEX IF NOT EXISTS wellness_listing ON vph.wellness_articles (status, category, updated_at DESC, id DESC);

-- Obsolete collections have their original structure and IDs, with no live API.
CREATE SCHEMA IF NOT EXISTS vph_legacy;
REVOKE ALL ON SCHEMA vph_legacy FROM PUBLIC;
CREATE TABLE IF NOT EXISTS vph_legacy.source_documents (
    source_collection text NOT NULL,
    source_id text NOT NULL,
    document jsonb NOT NULL,
    PRIMARY KEY (source_collection, source_id)
);
