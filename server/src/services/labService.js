import { randomBytes } from 'node:crypto';
import { postgresTransaction, queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';
import { requireCompletedCare } from './clinicalDocumentAccess.js';

const joins = `FROM vph.lab_orders l JOIN vph.appointments a ON a.id = l.appointment_id
  JOIN vph.consultation_slots s ON s.id = a.slot_id JOIN vph.doctor_profiles d ON d.id = s.doctor_profile_id
  JOIN vph.users u ON u.id = a.patient_id`;

async function rows(sql, values, query = queryPostgres) {
  const result = await query(sql, values);
  if (!result) throw new AppError('Laboratory storage is unavailable.', 503);
  return result.rows;
}

function selection(user, perspective) {
  const doctor = perspective === 'doctor';
  if (doctor && !user.roles.includes('doctor')) throw new AppError('Approved doctor access is required.', 403);
  const fields = `l.id, l.test_name AS "testName", l.instructions,
    d.professional_name AS "doctorName", u.full_name AS "patientName", l.version, l.created_at AS "createdAt",
    l.released_at AS "releasedAt", l.collection_at AS "collectionAt", l.collection_status AS "collectionStatus",
    ${doctor ? '' : "l.status='released' AND"} EXISTS (SELECT 1 FROM vph.lab_reports r WHERE r.order_id=l.id) AS "hasReport",
    ${doctor ? 'l.status' : "CASE WHEN l.status = 'released' THEN 'released' ELSE 'ordered' END"} AS status,
    ${doctor ? 'l.result' : "CASE WHEN l.status = 'released' THEN l.result END"} AS result`;
  return `SELECT ${fields} ${joins} WHERE a.${doctor ? 'doctor_id' : 'patient_id'} = $1`;
}

export async function listLabOrders(user, { perspective, page, bookingId = null }) {
  const limit = 12;
  const [{ total, records }] = await rows(`WITH matching AS (${selection(user, perspective)} AND ($4::text IS NULL OR l.appointment_id=$4)), paged AS (
      SELECT * FROM matching ORDER BY "createdAt" DESC, id DESC LIMIT $2 OFFSET $3
    )
    SELECT ARRAY(SELECT to_jsonb(r) FROM paged r ORDER BY r."createdAt" DESC, r.id DESC) AS records,
      (SELECT count(*)::int FROM matching) AS total`, [String(user._id), limit, (page - 1) * limit, bookingId]);
  return { records, pagination: { total, page, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function recentLabReleases(user) {
  const records = await rows(`SELECT l.id, l.test_name AS "testName", l.released_at AS "releasedAt"
    FROM vph.lab_orders l JOIN vph.appointments a ON a.id=l.appointment_id
    WHERE a.patient_id=$1 AND l.status='released' AND l.released_at >= now() - interval '7 days'
    ORDER BY l.released_at DESC, l.id DESC LIMIT 5`, [String(user._id)]);
  return { records };
}

export async function getLabOrder(user, id, perspective, query) {
  const [record] = await rows(`${selection(user, perspective)} AND l.id=$2${query ? ' FOR UPDATE OF l' : ''}`, [String(user._id), id], query);
  if (!record) throw new AppError('Lab order not found.', 404);
  return record;
}

const collectionTransitions = {
  request: ['unbooked', 'requested', 'cancelled', 'declined'], cancel: ['requested', 'confirmed'],
  confirm: ['requested'], decline: ['requested'],
};
const collectionTargets = { request: 'requested', cancel: 'cancelled', confirm: 'confirmed', decline: 'declined' };
const requestWindow = 60 * 24 * 60 * 60 * 1000;

export async function changeLabCollection(user, id, input) {
  const isDoctorAction = input.action === 'confirm' || input.action === 'decline';
  const perspective = isDoctorAction ? 'doctor' : 'patient';
  return postgresTransaction(async (query) => {
    const current = await getLabOrder(user, id, perspective, query);
    const at = input.action === 'request' ? new Date(input.at) : current.collectionAt;
    const target = collectionTargets[input.action];
    if (current.version === input.version + 1 && current.collectionStatus === target &&
        (input.action !== 'request' || current.collectionAt?.getTime() === at.getTime())) return current;
    if (current.status === 'released' || current.version !== input.version ||
        !collectionTransitions[input.action].includes(current.collectionStatus)) {
      throw new AppError('The collection request changed or this action is unavailable. Refresh and try again.', 409);
    }
    if (input.action === 'request' || input.action === 'confirm') {
      const now = Date.now();
      if (!at || at.getTime() <= now || at.getTime() > now + requestWindow) {
        throw new AppError('Choose a future collection time within the next 60 days.', 400);
      }
    }
    await query('UPDATE vph.lab_orders SET collection_at=$2, collection_status=$3, version=version+1, updated_at=now() WHERE id=$1',
      [id, at, target]);
    return getLabOrder(user, id, perspective, query);
  });
}

export async function getLabReport(user, id, perspective) {
  const isDoctor = perspective === 'doctor';
  if (isDoctor && !user.roles.includes('doctor')) throw new AppError('Approved doctor access is required.', 403);
  const [record] = await rows(`SELECT r.pdf FROM vph.lab_reports r JOIN vph.lab_orders l ON l.id=r.order_id
    JOIN vph.appointments a ON a.id=l.appointment_id WHERE r.order_id=$1 AND
    ${isDoctor ? 'a.doctor_id=$2' : "a.patient_id=$2 AND l.status='released'"}`, [id, String(user._id)]);
  if (!record) throw new AppError('Lab report not found.', 404);
  return record.pdf;
}

export async function setLabReport(user, id, version, pdf) {
  return postgresTransaction(async (query) => {
    const order = await getLabOrder(user, id, 'doctor', query);
    if (order.status !== 'result-draft') throw new AppError('Save a result draft before editing its report.', 409);
    if (order.version !== version) {
      const [match] = await rows('SELECT pdf=$2::bytea AS same FROM vph.lab_reports WHERE order_id=$1', [id, pdf], query);
      if (order.version === version + 1 && match?.same) return order;
      throw new AppError('The lab order changed. Refresh before continuing.', 409);
    }
    await query(`INSERT INTO vph.lab_reports (order_id, pdf) VALUES ($1,$2)
      ON CONFLICT (order_id) DO UPDATE SET pdf=EXCLUDED.pdf, uploaded_at=now()`, [id, pdf]);
    await query('UPDATE vph.lab_orders SET version=version+1, updated_at=now() WHERE id=$1', [id]);
    return getLabOrder(user, id, 'doctor', query);
  });
}

export async function createLabOrder(user, input) {
  await requireCompletedCare(user, input.slotId, input.bookingId);
  const id = randomBytes(12).toString('hex');
  const [created] = await rows(`INSERT INTO vph.lab_orders (id, appointment_id, creation_key, test_name, instructions)
    VALUES ($1,$2,$3,$4,$5) ON CONFLICT (appointment_id, creation_key) DO NOTHING RETURNING id`,
  [id, input.bookingId, input.creationKey, input.testName, input.instructions]);
  if (created) return { created: true, record: await getLabOrder(user, id, 'doctor') };
  const [existing] = await rows(`SELECT id FROM vph.lab_orders WHERE appointment_id=$1 AND creation_key=$2
    AND test_name=$3 AND instructions=$4`, [input.bookingId, input.creationKey, input.testName, input.instructions]);
  if (!existing) throw new AppError('This submission key was used for a different lab order.', 409);
  return { created: false, record: await getLabOrder(user, existing.id, 'doctor') };
}

export async function changeLabOrder(user, id, input) {
  const current = await getLabOrder(user, id, 'doctor');
  const release = input.action === 'release';
  if (release && current.status === 'released' && current.version === input.version + 1) return current;
  const allowed = release ? current.status === 'result-draft' : current.status !== 'released';
  if (!allowed || current.version !== input.version) throw new AppError('The lab order changed. Refresh before continuing.', 409);
  const [saved] = await rows(`UPDATE vph.lab_orders l SET status=$4, version=version+1,
      result=coalesce($5,result), released_at=CASE WHEN $4='released' THEN now() END, updated_at=now()
    WHERE l.id=$1 AND l.version=$2 AND l.status=$3
      AND EXISTS (SELECT 1 FROM vph.appointments a WHERE a.id=l.appointment_id AND a.doctor_id=$6)
    RETURNING l.id`, [id, input.version, current.status, release ? 'released' : 'result-draft',
    input.result ?? null, String(user._id)]);
  if (!saved) throw new AppError('The lab order changed. Refresh before continuing.', 409);
  return getLabOrder(user, id, 'doctor');
}
