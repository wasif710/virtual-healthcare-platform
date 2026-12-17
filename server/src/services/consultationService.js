import { queueZoomCleanup } from './zoomCleanupService.js';
import { consultationSlots, readSlot } from './appointmentStore.js';
import { releaseCareReservations } from './careScheduleStore.js';
import { postgresTransaction } from '../config/postgres.js';
import { findSharedCaseKeys } from './healthStore.js';
import { findAssessmentsForCases } from './assessmentStore.js';
import { AppError } from '../utils/AppError.js';
import { CONSULTATION_GRACE_PERIOD_MS, paidNoShowGraceMs } from '../constants/appointmentRules.js';
import { GUIDED_QUESTIONS } from '../constants/symptomQuestionnaire.js';
import { describeSymptomDetails } from '../constants/symptomCatalog.js';
import { symptomPresentation } from './symptomPresentation.js';

const summaryFields = ['complaint', 'findings', 'assessment', 'advice', 'followUp', 'allergyReview'];
const cutoff = (slot) => slot.endsAt.getTime() + (slot.activeBooking.paidBooking ? paidNoShowGraceMs() : CONSULTATION_GRACE_PERIOD_MS);

function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new AppError('Invalid record ID.', 400);
  }

  return value.toLowerCase();
}

function consultationOf(slot) {
  const value = slot.activeBooking.consultation;

  return {
    status: value?.status || 'scheduled',
    version: value?.version || 1,
    startedAt: value?.startedAt || null,
    completedAt: value?.completedAt || null,
    noShowAt: value?.noShowAt || null,
    noShowReason: value?.noShowReason || '',
    recordedBy: value?.recordedBy?.toString() || null,
    summary: value?.summary
      ? Object.fromEntries(
          summaryFields.filter((field) => field !== 'allergyReview' || value.summary.allergyReview)
            .map((field) => [field, value.summary[field]]),
        )
      : null,
  };
}

function sharedCaseOf(value) {
  if (!value) return null;

  return {
    caseId: value.caseId.toString(),
    version: value.version,
    title: value.title,
    description: value.description,
    concernType: value.concernType,
    symptomsStartedOn: value.symptomsStartedOn,
    clinicalStatusAtSharing: value.clinicalStatus,
    sharedAt: value.sharedAt,
  };
}

function toRecord(slot, detailed = false) {
  const booking = slot.activeBooking;
  const consultation = consultationOf(slot);
  const now = Date.now();
  const joinIsAllowed = consultation.status === 'in-progress';

  const result = {
    slotId: slot._id.toString(),
    bookingId: booking._id.toString(),
    doctorId: slot.doctor.toString(),
    patientId: booking.user.toString(),
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    bookedAt: booking.bookedAt,
    serverNow: new Date(now).toISOString(),
    startCutoffAt: new Date(cutoff(slot)).toISOString(),
    doctorMarksNoShow: booking.paidBooking,
    mode: slot.mode,
    status: consultation.status,
    version: consultation.version,
    hasSharedCase: Boolean(booking.sharedCase),
    zoomJoinUrl:
      slot.mode === 'online' &&
      joinIsAllowed
        ? booking.zoomMeeting?.joinUrl || null
        : null,
  };

  if (detailed) {
    result.reason = booking.reason;
    result.sharedCase = sharedCaseOf(booking.sharedCase);
    result.consultation = consultation;
  }

  return result;
}

function safeAssessmentView(assessment) {
  if (!assessment?.result || !assessment?.input) return null;

  return {
    selectedOptions: [...GUIDED_QUESTIONS.flatMap((question) => {
      const choice = question.options.find((item) => item.value === assessment.input.details?.[question.code]);
      return choice ? [{ code: question.code, question: question.label, answer: choice.label }] : [];
    }), ...describeSymptomDetails(assessment.input.symptomDetails)],
    level: assessment.result.level,
    presentation: symptomPresentation(assessment.result, assessment.input),
    title: assessment.result.title,
    action: assessment.result.action,
    reasons: Array.isArray(assessment.result.reasons)
      ? assessment.result.reasons
      : [],
    matchedRules: Array.isArray(assessment.result.matchedRules)
      ? assessment.result.matchedRules
      : [],
    ruleVersion: assessment.result.ruleVersion,
    assessedAt: assessment.result.assessedAt,
    input: {
      age: assessment.input.age,
      days: assessment.input.days,
      severity: assessment.input.severity,
      symptoms: assessment.input.symptoms,
      flags: assessment.input.flags,
      answers: assessment.input.answers,
      details: assessment.input.details,
      careContext: assessment.input.careContext || 'none',
    },
  };
}

function assessmentPriority(level) {
  if (level === 'emergency') return 0;
  if (level === 'urgent') return 1;
  return 2;
}

function priorityLabel(level) {
  if (level === 'emergency') return 'emergency-warning';
  if (level === 'urgent') return 'urgent';
  return 'standard';
}

// Attach an assessment only when its generated health case was explicitly
// shared with the doctor at booking. Never look up a patient's unrelated
// or latest assessment.
async function addSharedAssessments(slots, records) {
  const linkedCases = slots
    .map((slot, index) => {
      const sharedCase = slot.activeBooking.sharedCase;

      if (!sharedCase?.caseId) return null;

      return {
        index,
        caseId: sharedCase.caseId,
        patientId: slot.activeBooking.user,
      };
    })
    .filter(Boolean);

  if (linkedCases.length === 0) return records;

  const cases = await findSharedCaseKeys(linkedCases);

  if (cases.length === 0) return records;

  const caseByOwnerAndId = new Map(
    cases.map((item) => [
      `${String(item.user)}:${String(item._id)}`,
      item,
    ]),
  );

  const linked = cases.filter((item) => item.creationKey);
  if (linked.length === 0) return records;
  const assessments = await findAssessmentsForCases(linked);

  const assessmentByOwnerAndKey = new Map(
    assessments.map((item) => [
      `${String(item.user)}:${item.caseCreationKey}`,
      item,
    ]),
  );

  return records.map((record, index) => {
    const slot = slots[index];
    const sharedCase = slot.activeBooking.sharedCase;

    if (!sharedCase?.caseId) {
      return {
        ...record,
        triage: null,
        priority: 'standard',
      };
    }

    const patientId = String(slot.activeBooking.user);
    const caseRecord = caseByOwnerAndId.get(
      `${patientId}:${String(sharedCase.caseId)}`,
    );

    if (!caseRecord?.creationKey) {
      return {
        ...record,
        triage: null,
        priority: 'standard',
      };
    }

    const assessment = assessmentByOwnerAndKey.get(
      `${patientId}:${caseRecord.creationKey}`,
    );
    const triage = safeAssessmentView(assessment);

    return {
      ...record,
      triage,
      priority: priorityLabel(triage?.level),
    };
  });
}

async function accessibleSlot(user, slotId, bookingId, doctorOnly = false, query) {
  const id = objectId(slotId);
  const booking = String(objectId(bookingId));
  const slot = await readSlot(id, query, Boolean(query));
  if (!slot || slot.status !== 'booked' || slot.activeBooking?._id !== booking ||
      (slot.doctor !== String(user._id) && slot.activeBooking.user !== String(user._id))) {
    throw new AppError('Consultation not found.', 404);
  }

  const isDoctor = slot.doctor.toString() === user._id.toString();
  const isPatient =
    slot.activeBooking.user.toString() === user._id.toString();

  if (isDoctor && isPatient) {
    throw new AppError('You cannot provide your own consultation.', 403);
  }

  if (doctorOnly && !isDoctor) {
    throw new AppError(
      'Only the assigned doctor can record this consultation.',
      403,
    );
  }

  if (isDoctor && !user.roles.includes('doctor')) {
    throw new AppError('Approved doctor access is required.', 403);
  }

  return slot;
}

const messageFields = 'id::text AS id, sender_id AS "senderId", body, created_at AS "createdAt"';

async function chatSlot(user, slotId, bookingId, query) {
  const slot = await accessibleSlot(user, slotId, bookingId, false, query);
  if (slot.mode !== 'online') throw new AppError('Consultation chat is available for online bookings.', 409);
  return slot;
}

export async function listConsultationMessages(user, slotId, bookingId, before) {
  return postgresTransaction(async (query) => {
    const slot = await chatSlot(user, slotId, bookingId, query);
    const { rows } = await query(`SELECT ${messageFields} FROM vph.consultation_messages
      WHERE appointment_id=$1 AND ($2::bigint IS NULL OR id < $2)
      ORDER BY vph.consultation_messages.id DESC LIMIT 51`, [slot.activeBooking._id, before]);
    const page = rows.slice(0, 50);
    return { messages: page.reverse(), nextBefore: rows.length > 50 ? page[0].id : null,
      canSend: consultationOf(slot).status === 'in-progress' };
  });
}

export async function sendConsultationMessage(user, slotId, bookingId, { body, clientMessageId }) {
  return postgresTransaction(async (query) => {
    const slot = await chatSlot(user, slotId, bookingId, query);
    const params = [slot.activeBooking._id, String(user._id), clientMessageId];
    const { rows: [existing] } = await query(`SELECT ${messageFields} FROM vph.consultation_messages
      WHERE appointment_id=$1 AND sender_id=$2 AND client_message_id=$3`, params);
    if (existing) {
      if (existing.body !== body) throw new AppError('This message was already sent with different text.', 409);
      return { message: existing };
    }
    if (consultationOf(slot).status !== 'in-progress') {
      throw new AppError('Messages can be sent while the consultation is in progress.', 409);
    }
    const { rows: [message] } = await query(`INSERT INTO vph.consultation_messages
      (appointment_id, sender_id, client_message_id, body) VALUES ($1,$2,$3,$4) RETURNING ${messageFields}`,
    [...params, body]);
    return { message };
  });
}

const automaticNoShowReason = 'The consultation was not started within 10 minutes after the scheduled end.';

async function persistTransition(slot, consultation, expected, { start, expiry } = {}) {
  return postgresTransaction(async (query) => {
    const latest = await readSlot(slot._id, query, true);
    if (latest?.activeBooking?._id !== slot.activeBooking._id || latest.status !== 'booked') return null;
    const current = consultationOf(latest);
    if (current.status !== expected.status || current.version !== expected.version) return null;
    if (start) {
      const { rows: [{ now }] } = await query('SELECT clock_timestamp() AS now');
      if ((latest.mode !== 'online' && now < latest.startsAt) || now.getTime() > cutoff(latest)) return null;
    }
    if (expiry && (latest.activeBooking.paidBooking || cutoff(latest) >= expiry.getTime())) return null;
    const { status, version, startedAt, completedAt, noShowAt, recordedBy, summary, noShowReason } = consultation;
    const bookingId = latest.activeBooking._id;
    const finalized = status === 'completed' || status === 'no-show';
    await query(`INSERT INTO vph.consultations
      (appointment_id, status, version, started_at, completed_at, no_show_at, recorded_by, summary, no_show_reason)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (appointment_id) DO UPDATE SET status = EXCLUDED.status, version = EXCLUDED.version,
        started_at = EXCLUDED.started_at, completed_at = EXCLUDED.completed_at, no_show_at = EXCLUDED.no_show_at,
        recorded_by = EXCLUDED.recorded_by, summary = EXCLUDED.summary, no_show_reason = EXCLUDED.no_show_reason`,
    [bookingId, status, version, startedAt, completedAt, noShowAt, recordedBy == null ? null : String(recordedBy), summary, noShowReason]);
    if (finalized) {
      await query("UPDATE vph.appointment_reschedules SET status='rejected', reviewed_at=now() WHERE appointment_id=$1 AND status='pending'", [bookingId]);
      await releaseCareReservations(query, { bookingId });
      await queueZoomCleanup(slot._id, latest.activeBooking.zoomMeeting?.meetingId, status, query, noShowAt ?? completedAt);
      await query('UPDATE vph.consultations SET zoom_meeting = NULL WHERE appointment_id = $1', [bookingId]);
    }
    return readSlot(slot._id, query);
  });
}

async function saveTransition(slot, current, consultation, options) {
  const updated = await persistTransition(slot, consultation, current, options);
  if (!updated) throw new AppError('This booking changed. Refresh the consultation before continuing.', 409);
  return { record: toRecord(updated, true) };
}

export async function finalizeExpiredConsultation(slot, now) {
  const current = consultationOf(slot);
  if (current.status !== 'scheduled' || slot.activeBooking.paidBooking) return null;
  return persistTransition(slot, {
    ...current, status: 'no-show', version: current.version + 1, noShowAt: now,
    noShowReason: automaticNoShowReason, recordedBy: null,
  }, current, { expiry: now });
}

async function listDoctorPriorityQueue(user, { page, limit, startsFrom, startsBefore }) {
  const { slots } = await consultationSlots({
    user: user._id, perspective: 'doctor', status: 'scheduled', oldestFirst: true,
    after: new Date(Date.now() - CONSULTATION_GRACE_PERIOD_MS), includePendingNoShows: true, startsFrom, startsBefore,
  });

  const baseRecords = slots.map((slot) => ({ ...toRecord(slot), zoomJoinUrl: null }));
  const enrichedRecords = await addSharedAssessments(slots, baseRecords);

  const rankedRecords = enrichedRecords
    .map((record) => ({
      record,
      rank: assessmentPriority(record.triage?.level),
    }))
    .sort((left, right) => (
      left.rank - right.rank ||
      new Date(left.record.startsAt) - new Date(right.record.startsAt) ||
      new Date(left.record.bookedAt) - new Date(right.record.bookedAt) ||
      left.record.bookingId.localeCompare(right.record.bookingId)
    ))
    .map(({ record }) => record);

  const counts = rankedRecords.reduce(
    (summary, record) => {
      if (record.priority === 'urgent') summary.urgent += 1;
      else if (record.priority === 'emergency-warning') {
        summary.emergencyWarnings += 1;
      } else {
        summary.standard += 1;
      }

      return summary;
    },
    {
      total: rankedRecords.length,
      emergencyWarnings: 0,
      urgent: 0,
      standard: 0,
    },
  );

  const start = (page - 1) * limit;

  return {
    records: rankedRecords.slice(start, start + limit),
    pagination: {
      page,
      limit,
      total: rankedRecords.length,
      totalPages: Math.ceil(rankedRecords.length / limit),
    },
    queueSummary: counts,
  };
}

export async function listConsultations(
  user,
  { perspective, status, page, limit, startsFrom, startsBefore },
) {
  if (perspective === 'doctor' && !user.roles.includes('doctor')) {
    throw new AppError('Approved doctor access is required.', 403);
  }

  if (perspective === 'doctor' && status === 'scheduled') {
    return listDoctorPriorityQueue(user, { page, limit, startsFrom, startsBefore });
  }

  const { slots, total } = await consultationSlots({ user: user._id, perspective, status, page, limit, startsFrom, startsBefore });

  let records = slots.map((slot) => toRecord(slot));

  if (perspective === 'doctor') {
    records = records.map((record) => record.status === 'scheduled' ? { ...record, zoomJoinUrl: null } : record);
    records = await addSharedAssessments(slots, records);
  }

  return {
    records,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getConsultation(user, slotId, bookingId) {
  let slot = await accessibleSlot(user, slotId, bookingId);
  const current = consultationOf(slot);
  const now = new Date();

  // Finalize an authorized expired booking on read as well as in the worker.
  // A competing doctor start wins safely if its status/version changed first.
  if (current.status === 'scheduled' && !slot.activeBooking.paidBooking && now.getTime() > cutoff(slot)) {
    const updated = await finalizeExpiredConsultation(slot, now);
    slot = updated || await accessibleSlot(user, slotId, bookingId);
  }
  let record = toRecord(slot, true);

  const isAssignedDoctor =
    slot.doctor.toString() === user._id.toString() &&
    user.roles.includes('doctor');

  if (isAssignedDoctor) {
    if (record.status === 'scheduled') record.zoomJoinUrl = null;
    [record] = await addSharedAssessments([slot], [record]);
  }

  return { record };
}

export async function startConsultation(user, slotId, bookingId, input) {
  const slot = await accessibleSlot(user, slotId, bookingId, true);
  const current = consultationOf(slot);

  if (
    current.status === 'in-progress' &&
    current.version === input.version + 1
  ) {
    return { record: toRecord(slot, true) };
  }

  if (current.status !== 'scheduled' || current.version !== input.version) {
    throw new AppError(
      'Only an unchanged scheduled consultation can be started.',
      409,
    );
  }

  const now = new Date();

  if (
    (slot.mode !== 'online' && now < slot.startsAt) ||
    now.getTime() > cutoff(slot)
  ) {
    throw new AppError(
      slot.activeBooking.paidBooking ? 'Start during the booking window shown for this consultation.' :
        'Start at the booked time or within 10 minutes after the slot ends.',
      409,
    );
  }

  return saveTransition(slot, current,
    {
      ...current,
      status: 'in-progress',
      version: input.version + 1,
      startedAt: now,
      recordedBy: user._id,
    }, { start: true });
}

export async function completeConsultation(user, slotId, bookingId, input) {
  const slot = await accessibleSlot(user, slotId, bookingId, true);
  const current = consultationOf(slot);

  const sameSummary =
    current.summary &&
    summaryFields.every(
      (field) => current.summary[field] === input.summary[field],
    );

  if (
    current.status === 'completed' &&
    current.version === input.version + 1 &&
    sameSummary
  ) {
    return { record: toRecord(slot, true) };
  }

  if (
    current.status !== 'in-progress' ||
    current.version !== input.version
  ) {
    throw new AppError(
      'Start the consultation first, or refresh its latest status.',
      409,
    );
  }

  return saveTransition(slot, current,
    {
      ...current,
      status: 'completed',
      version: input.version + 1,
      completedAt: new Date(),
      recordedBy: user._id,
      summary: input.summary,
    });
}

export async function markNoShow(user, slotId, bookingId, input) {
  const slot = await accessibleSlot(user, slotId, bookingId, true);
  const current = consultationOf(slot);

  if (
    current.status === 'no-show' &&
    current.version === input.version + 1 &&
    current.noShowReason === input.reason
  ) {
    return { record: toRecord(slot, true) };
  }

  if (
    current.status !== 'scheduled' ||
    current.version !== input.version ||
    new Date().getTime() <=
      cutoff(slot)
  ) {
    throw new AppError(
      'A consultation can be recorded as not started only after its grace period.',
      409,
    );
  }

  return saveTransition(slot, current,
    {
      ...current,
      status: 'no-show',
      version: input.version + 1,
      noShowAt: new Date(),
      noShowReason: input.reason,
      recordedBy: user._id,
    });
}
