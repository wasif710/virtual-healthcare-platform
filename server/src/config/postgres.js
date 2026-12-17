import pg from 'pg';

let pool;

export async function checkPostgres() {
  if (!pool) return false;

  // Check the imported schema without reading or returning patient records.
  const { rows: [schema] } = await pool.query(`
    SELECT to_regclass('vph.users') IS NOT NULL
       AND to_regclass('vph.appointment_history') IS NOT NULL
       AND to_regclass('vph.completed_consultations') IS NOT NULL
       AND to_regclass('vph.repeat_patients') IS NOT NULL AS ready
  `);

  if (!schema.ready) throw new Error('VHP PostgreSQL schema is missing.');
  return true;
}

export async function connectPostgres(connectionString = process.env.DATABASE_URL) {
  if (!connectionString?.trim()) return false;

  pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
    idleTimeoutMillis: 30000,
  });
  pool.on('error', (error) => {
    console.error(`PostgreSQL pool error: ${error.code || error.name}`);
  });

  try {
    return await checkPostgres();
  } catch (error) {
    await closePostgres();
    // Connection and SQL errors can expose environment or database values.
    throw new Error('Could not connect to PostgreSQL or verify the VHP schema.', { cause: error });
  }
}

export async function closePostgres() {
  const currentPool = pool;
  pool = undefined;
  if (currentPool) await currentPool.end();
}

export function queryPostgres(sql, parameters) {
  if (!pool) return null;
  return pool.query(sql, parameters);
}

export async function verifyOperationalStorage() {
  const tables = ['health_profiles', 'health_cases', 'symptom_assessments', 'follow_up_plans',
    'emergency_requests', 'wellness_articles', 'admin_audits', 'disease_reports',
    'prescriptions', 'lab_orders', 'insurance_requests', 'appointment_payments', 'payment_events'];
  const result = await queryPostgres(`
    SELECT (SELECT bool_and(to_regclass('vph.' || name) IS NOT NULL) FROM unnest($1::text[]) AS tables(name)) AS ready,
      to_regclass('vph.appointment_reschedules') IS NOT NULL
        AND to_regclass('vph.payment_reviews') IS NOT NULL
        AND (SELECT count(*) = 3 FROM information_schema.columns
          WHERE table_schema='vph' AND table_name='appointments'
            AND column_name IN ('booking_state', 'hold_expires_at', 'fee_at_booking_minor')) AS advance_booking_ready
  `, [tables]);
  if (!result?.rows[0]?.ready) throw new Error('Apply the PostgreSQL operational schema before starting the API.');
  if (!result.rows[0].advance_booking_ready) {
    throw Object.assign(new Error('The advance-booking schema is missing.'), { code: 'VPH_ADVANCE_BOOKING_SCHEMA_REQUIRED' });
  }
  const { rows: [security] } = await queryPostgres(`SELECT to_regclass('vph.account_mfa') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='vph' AND table_name='doctor_profiles'
      AND column_name='profile_edit_version') AS ready`);
  if (!security.ready) throw Object.assign(new Error('The account-security schema is missing.'), { code: 'VPH_ACCOUNT_SECURITY_SCHEMA_REQUIRED' });
  const { rows: [chat] } = await queryPostgres("SELECT to_regclass('vph.consultation_messages') IS NOT NULL AS ready");
  if (!chat.ready) throw Object.assign(new Error('The consultation-chat schema is missing.'), { code: 'VPH_CONSULTATION_CHAT_SCHEMA_REQUIRED' });
  const { rows: [matching] } = await queryPostgres(`SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='vph' AND table_name='doctor_profiles' AND column_name='visit_practice_location') AS ready`);
  if (!matching.ready) throw Object.assign(new Error('The home-visit matching schema is missing.'), { code: 'VPH_HOME_VISIT_MATCHING_SCHEMA_REQUIRED' });
  const { rows: [pharmacy] } = await queryPostgres("SELECT to_regclass('vph.pharmacy_requests') IS NOT NULL AS ready");
  if (!pharmacy.ready) throw Object.assign(new Error('The pharmacy fulfillment schema is missing.'), { code: 'VPH_PHARMACY_SCHEMA_REQUIRED' });
  const { rows: [lab] } = await queryPostgres(`SELECT to_regclass('vph.lab_reports') IS NOT NULL AND
    (SELECT count(*)=2 FROM information_schema.columns WHERE table_schema='vph' AND table_name='lab_orders'
      AND column_name IN ('collection_at','collection_status')) AS ready`);
  if (!lab.ready) throw Object.assign(new Error('The laboratory collection and reports schema is missing.'), { code: 'VPH_LAB_REPORTS_SCHEMA_REQUIRED' });
  const { rows: [billing] } = await queryPostgres(`SELECT count(*)=2 AS ready FROM information_schema.columns
    WHERE table_schema='vph' AND ((table_name='home_visits' AND column_name='fee_minor')
      OR (table_name='appointment_payments' AND column_name='home_visit_id'))`);
  if (!billing.ready) throw Object.assign(new Error('The home-visit billing schema is missing.'), { code: 'VPH_HOME_VISIT_BILLING_SCHEMA_REQUIRED' });
}

export async function postgresTransaction(work) {
  if (!pool) throw new Error('PostgreSQL is required.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client.query.bind(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
