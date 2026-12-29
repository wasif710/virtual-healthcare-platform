import 'dotenv/config';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import argon2 from 'argon2';
import { closePostgres, connectPostgres, postgresTransaction } from '../src/config/postgres.js';
import { CITIES, DISEASES } from '../src/constants/diseaseMapCatalog.js';
import { validateDemoDatabase } from './postgres-demo-target.js';

const namespace = 'vhp-heatmap-fixtures-v1';
const note = 'Synthetic VHP heatmap test data';
const givenNames = 'Ayesha Fatima Hira Maryam Sana Zainab Amna Iqra Mahnoor Rabia Nimra Laiba Sidra Saira Samina Ahmed Bilal Hamza Hassan Ali Usman Umar Abdullah Salman Imran Shahzaib Saad Fahad Adnan Zeeshan'.split(' ');
const familyNames = 'Khan Malik Qureshi Siddiqui Sheikh Mirza Butt Mughal Hussain Iqbal Akhtar Mahmood Rehman Nadeem Javed Anwar Raza Shah Naqvi Kazmi Bukhari Abbasi Awan Chaudhry Gill Cheema Bajwa Arain Sial Kamboh Hashmi Farooqi Ansari Khokhar Durrani Afridi Yousafzai Khattak Abbasi-Khan Janjua'.split(' ');
const doctorNames = ['Sara Qureshi', 'Noman Ahmad', 'Maham Siddiqui', 'Asad Malik', 'Areeba Zaman',
  'Daniyal Javed', 'Hina Rashid', 'Zubair Shah', 'Farah Iqbal', 'Saima Rehman', 'Tariq Mahmood', 'Rida Hussain'];

const id = (label) => createHash('sha256').update(namespace + ':' + label).digest('hex').slice(0, 24);
const stamp = (year, month, day, hour) => new Date(Date.UTC(year, month, day, hour - 5)).toISOString();
const email = (role, index) => `heatmap.${role}.${String(index + 1).padStart(4, '0')}@vhp-heatmap.example.test`;

export function buildHeatmapFixtures({ year = 2025, firstMonth = 0 } = {}) {
  const doctors = CITIES.map((city, i) => ({
    id: id('doctor:' + i), profile: id('profile:' + i), name: doctorNames[i] + ' (Synthetic)',
    email: email('doctor', i), city: city.name, registration: 'SYNTH-HEATMAP-' + (i + 1),
  }));
  const visits = Array.from({ length: 1200 }, (_, i) => {
    const withinMonth = i % 300;
    const city = Math.floor(withinMonth / DISEASES.length) % CITIES.length;
    const disease = DISEASES[withinMonth % DISEASES.length];
    const month = firstMonth + Math.floor(i / 300);
    const day = 2 + Math.floor(withinMonth / (DISEASES.length * CITIES.length));
    const hour = 9 + withinMonth % DISEASES.length;
    return {
      id: id('patient:' + i), name: givenNames[i % givenNames.length] + ' ' + familyNames[Math.floor(i / givenNames.length)] + ' (Synthetic)',
      email: email('patient', i), doctor: doctors[city].id, profile: doctors[city].profile,
      city: CITIES[city].code, city_name: CITIES[city].name, disease: disease.code,
      slot: id('slot:' + i), booking: id('booking:' + i), health_case: id('case:' + i), report: id('report:' + i),
      starts: stamp(year, month, day, hour), booked: stamp(year, month, day - 1, hour),
    };
  });
  return { doctors, visits };
}

export function validateHeatmapTarget(connectionString, environment) {
  if (environment !== 'development') throw new Error('Heatmap seeding requires NODE_ENV=development.');
  const database = validateDemoDatabase(connectionString, environment);
  if (!/^vhp_demo_heatmap(?:_[a-z0-9_]+)?$/.test(database)) {
    throw new Error('Use a dedicated vhp_demo_heatmap database.');
  }
  return database;
}

export async function stageFixtures(query, { doctors, visits } = buildHeatmapFixtures()) {
  await query(`CREATE TEMP TABLE heatmap_doctors ON COMMIT DROP AS SELECT *
    FROM jsonb_to_recordset($1::jsonb) AS x(id text, profile text, name text, email text, city text, registration text)`,
  [JSON.stringify(doctors)]);
  await query(`CREATE TEMP TABLE heatmap_visits ON COMMIT DROP AS SELECT *
    FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text, email text, doctor text, profile text,
      city text, city_name text, disease text, slot text, booking text, health_case text, report text,
      starts timestamptz, booked timestamptz)`, [JSON.stringify(visits)]);
}

async function existingAccounts(query) {
  const { rows: [result] } = await query(`
    WITH expected AS (SELECT id, name, email, ARRAY['user'] AS roles FROM heatmap_visits
      UNION ALL SELECT id, name, email, ARRAY['user','doctor'] FROM heatmap_doctors)
    SELECT count(u.id)::int AS total,
      count(u.id) FILTER (WHERE u.email <> e.email OR u.full_name <> e.name OR u.roles <> e.roles)::int AS conflicts
    FROM expected e LEFT JOIN vph.users u ON u.id=e.id
  `);
  if (result.conflicts) throw new Error('An existing account conflicts with the seed identity. Transaction stopped.');
  return result.total;
}

export async function seedHeatmap(query, { existingHashes } = {}) {
  const existing = await existingAccounts(query);
  if (existing === 1212) return { inserted: 0, ...await verifyHeatmap(query) };
  if (existing) throw new Error('Partial seed found. Review or clean up before seeding again.');
  const { rows: accounts } = await query('SELECT id FROM heatmap_doctors UNION ALL SELECT id FROM heatmap_visits');
  const hashes = existingHashes ?? [];
  if (!existingHashes) {
    for (let index = 0; index < accounts.length; index += 4) {
      const batch = accounts.slice(index, index + 4);
      hashes.push(...await Promise.all(batch.map(async ({ id }) => ({
        id, hash: await argon2.hash('abcd12345', { type: argon2.argon2id }),
      }))));
    }
  }
  await query(`INSERT INTO vph.users (id,full_name,email,password_hash,roles)
    WITH credentials AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id text, hash text))
    SELECT id,name,email,hash,ARRAY['user','doctor'] FROM heatmap_doctors JOIN credentials USING (id)
    UNION ALL SELECT id,name,email,hash,ARRAY['user'] FROM heatmap_visits JOIN credentials USING (id)`, [JSON.stringify(hashes)]);
  await query(`INSERT INTO vph.doctor_profiles (id,user_id,professional_name,registration_number,specialty,qualification,
      experience_years,phone,city,workplace,biography,status)
    SELECT profile,id,name,registration,'general-medicine','Synthetic credential',5,'+12025550147',
      city,$1,$1,'approved' FROM heatmap_doctors`, [note]);
  await query(`INSERT INTO vph.health_cases (id,user_id,title,description,concern_type,clinical_status,
      information_source,creation_key,created_at,updated_at)
    SELECT health_case,id,$1,$1,'symptoms','active','synthetic',health_case,booked,booked FROM heatmap_visits`, [note]);
  await query(`INSERT INTO vph.consultation_slots (id,doctor_id,doctor_profile_id,starts_at,ends_at,mode,
      fee_pkr,clinic_address,status,created_at,updated_at)
    SELECT slot,doctor,profile,starts,starts+interval '30 minutes','in-person',0,
      $1 || ', ' || city_name,'booked',booked,starts FROM heatmap_visits`, [note]);
  await query(`INSERT INTO vph.appointments (id,slot_id,doctor_id,patient_id,reason,shared_case,booked_at,booking_state)
    SELECT booking,slot,doctor,id,$1,jsonb_build_object('caseId',health_case,'version',1,'title',$1::text,
      'description',$1::text,'concernType','symptoms','symptomsStartedOn','','clinicalStatus','active','sharedAt',booked),
      booked,'confirmed' FROM heatmap_visits`, [note]);
  const summary = Object.fromEntries(['complaint','findings','assessment','advice','followUp'].map((key) => [key, note]));
  await query(`INSERT INTO vph.consultations (appointment_id,status,version,started_at,completed_at,recorded_by,summary)
    SELECT booking,'completed',3,starts,starts+interval '20 minutes',doctor,$1::jsonb FROM heatmap_visits`, [summary]);
  await query(`INSERT INTO vph.disease_reports (id,health_case,patient,doctor,slot,booking_id,synthetic,disease,city,
      reporting_month,revisions,created_at,updated_at)
    SELECT report,health_case,id,doctor,slot,booking,true,disease,city,to_char(starts AT TIME ZONE 'Asia/Karachi','YYYY-MM'),
      jsonb_build_array(jsonb_build_object('actor',doctor,'disease',disease,'city',city,'status','active',
        'version',1,'at',starts+interval '20 minutes')),starts+interval '20 minutes',starts+interval '20 minutes'
    FROM heatmap_visits`);
  return { inserted: 1212, ...await verifyHeatmap(query) };
}

async function verifyHeatmap(query) {
  const { rows: [counts] } = await query(`SELECT
    (SELECT count(*)::int FROM heatmap_visits f JOIN vph.users u USING (id)) AS patients,
    (SELECT count(*)::int FROM heatmap_doctors f JOIN vph.doctor_profiles d ON d.id=f.profile AND d.user_id=f.id AND d.status='approved') AS doctors,
    (SELECT count(*)::int FROM heatmap_visits f JOIN vph.appointments a ON a.id=f.booking AND a.booking_state='confirmed') AS appointments,
    (SELECT count(*)::int FROM heatmap_visits f JOIN vph.consultations c ON c.appointment_id=f.booking AND c.status='completed') AS consultations,
    (SELECT count(*)::int FROM heatmap_visits f JOIN vph.disease_reports r ON r.id=f.report AND r.synthetic
      JOIN vph.appointments a ON a.id=r.booking_id AND a.patient_id=r.patient AND a.doctor_id=r.doctor AND a.slot_id=r.slot
      JOIN vph.consultations c ON c.appointment_id=a.id AND c.status='completed' AND c.recorded_by=r.doctor
      JOIN vph.health_cases h ON h.id=r.health_case AND h.user_id=r.patient AND h.id=a.shared_case->>'caseId'
      WHERE r.disease=f.disease AND r.city=f.city AND c.started_at=f.starts
        AND c.completed_at=f.starts+interval '20 minutes'
        AND r.reporting_month=to_char(c.completed_at AT TIME ZONE 'Asia/Karachi','YYYY-MM')) AS reports
  `);
  if (counts.doctors !== 12 || ['patients','appointments','consultations','reports'].some((key) => counts[key] !== 1200)) {
    throw new Error('Fixture counts or consultation links did not match. Transaction stopped.');
  }
  return counts;
}

async function cleanupHeatmap(query) {
  await existingAccounts(query);
  // Refuse to remove records added to fixtures by later activity.
  await query('LOCK TABLE vph.account_mfa, vph.consultation_messages, vph.disease_reports IN SHARE ROW EXCLUSIVE MODE');
  const { rows: [guard] } = await query(`SELECT
    EXISTS (SELECT 1 FROM vph.account_mfa WHERE user_id IN (SELECT id FROM heatmap_doctors UNION SELECT id FROM heatmap_visits))
    OR EXISTS (SELECT 1 FROM vph.consultation_messages WHERE appointment_id IN (SELECT booking FROM heatmap_visits)
      OR sender_id IN (SELECT id FROM heatmap_doctors UNION SELECT id FROM heatmap_visits))
    OR EXISTS (SELECT 1 FROM vph.disease_reports r JOIN heatmap_visits f
      ON (r.health_case=f.health_case OR r.booking_id=f.booking OR r.patient=f.id) WHERE r.id<>f.report OR NOT r.synthetic)
    AS attached`);
  if (guard.attached) throw new Error('Additional activity is attached to the fixtures. Cleanup stopped.');
  const reports = await query('DELETE FROM vph.disease_reports WHERE synthetic AND id IN (SELECT report FROM heatmap_visits)');
  const consultations = await query('DELETE FROM vph.consultations WHERE appointment_id IN (SELECT booking FROM heatmap_visits)');
  const appointments = await query('DELETE FROM vph.appointments WHERE id IN (SELECT booking FROM heatmap_visits)');
  await query('DELETE FROM vph.consultation_slots WHERE id IN (SELECT slot FROM heatmap_visits)');
  await query('DELETE FROM vph.health_cases WHERE id IN (SELECT health_case FROM heatmap_visits) AND information_source=\'synthetic\'');
  await query('DELETE FROM vph.doctor_profiles WHERE id IN (SELECT profile FROM heatmap_doctors)');
  const accounts = await query('DELETE FROM vph.users WHERE id IN (SELECT id FROM heatmap_doctors UNION SELECT id FROM heatmap_visits)');
  return { accounts: accounts.rowCount, appointments: appointments.rowCount, consultations: consultations.rowCount, reports: reports.rowCount };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { HEATMAP_DATABASE_URL, NODE_ENV } = process.env;
    const database = validateHeatmapTarget(HEATMAP_DATABASE_URL, NODE_ENV);
    const action = process.argv[2] ?? 'seed';
    if (!['seed', 'cleanup'].includes(action) || process.argv.length > 3) throw new Error('Use seed or cleanup.');
    if (!await connectPostgres(HEATMAP_DATABASE_URL)) throw new Error('PostgreSQL is unavailable.');
    const counts = await postgresTransaction(async (query) => {
      const { rows: [target] } = await query('SELECT current_database() AS name');
      if (target.name !== database) throw new Error('The connected database does not match the requested seed database.');
      await query('SELECT pg_advisory_xact_lock(608041291)');
      await stageFixtures(query);
      return action === 'seed' ? seedHeatmap(query) : cleanupHeatmap(query);
    });
    console.log(database, action, counts);
  } catch (error) {
    console.error('Heatmap operation failed:', error.code || error.cause?.code || error.message);
    process.exitCode = 1;
  } finally {
    await closePostgres();
  }
}
