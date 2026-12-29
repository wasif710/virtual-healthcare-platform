import { Router } from 'express';
import { ensureCareAvailable } from '../services/careScheduleStore.js';
import { expireHomeVisits, nextOfferDeadline, offerNextHomeVisitDoctor } from '../services/homeVisitLifecycleService.js';
import { homeVisitFeeMinor } from '../constants/homeVisitRules.js';
import { z } from 'zod';

import { findHealthCase, reviewHealthCase } from '../services/healthStore.js';
import { changeVisit, createVisit, findVisit, findVisitByCreationKey, listOversightVisits, listVisits, nearestHomeVisitDoctors } from '../services/homeVisitStore.js';
import { discoverDoctors, findDoctorProfile } from '../services/doctorProfileStore.js';
import { isActiveAccount } from '../services/accountStore.js';

import { getConsultation } from '../services/consultationService.js';
import {
  requireAuth,
  requireRoles,
} from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { coordinatesSchema } from '../validators/locationSchema.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

router.use(requireAuth);
router.use(csrfProtection);

const VISIT_DURATION_MINUTES = 60;
const VISIT_DURATION_MS = VISIT_DURATION_MINUTES * 60 * 1000;
const BOOKING_NOTICE_MS = 30 * 60 * 1000;
const MAX_BOOKING_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const version = z.number().int().min(1);

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new AppError('Invalid request parameters.', 400);
  }

  return result.data;
}

function send(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertBookableTime(startsAt, endsAt) {
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  const now = Date.now();

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new AppError('Choose a valid visit time.', 400);
  }

  if (end - start !== VISIT_DURATION_MS) {
    throw new AppError(
      `A home visit must be ${VISIT_DURATION_MINUTES} minutes long.`,
      400,
    );
  }

  if (start < now + BOOKING_NOTICE_MS) {
    throw new AppError(
      'Choose a visit time at least 30 minutes in the future.',
      400,
    );
  }

  if (start > now + MAX_BOOKING_WINDOW_MS) {
    throw new AppError('Visits can be scheduled up to 60 days ahead.', 400);
  }
}

async function assertDoctorHasNoConflict(doctorId, startsAt, endsAt, excludedVisitId, patientId) {
  await ensureCareAvailable([doctorId, patientId].filter(Boolean), startsAt, endsAt, { visitId: excludedVisitId });
}

async function getEligibleDoctor(doctorId, requestedCity) {
  const [profile, activeAccount] = await Promise.all([
    findDoctorProfile({ userId: doctorId, approved: true }),
    isActiveAccount(doctorId, { excludeAdmin: true }),
  ]);

  if (!profile || !activeAccount) {
    throw new AppError('Choose an approved, active doctor.', 409);
  }

  if (
    profile.city &&
    !new RegExp(escapeRegex(requestedCity), 'i').test(profile.city)
  ) {
    throw new AppError(
      'This doctor is not listed in the requested city.',
      409,
    );
  }

  return profile;
}

export function publicVisit(record, scope = 'patient') {
  const lastEvent = record.events?.at(-1);

  return {
    id: String(record._id),
    patientName: record.patientName,
    doctorName: record.doctorName,
    city: record.city,
    address: record.address,
    feeMinor: record.feeMinor,
    contactPhone: record.contactPhone,
    ...(scope === 'admin' ? {} : { reason: record.reason, completionNote: record.completionNote }),
    escalation: record.adminEscalation?.updatedAt ? { status: record.adminEscalation.status, note: record.adminEscalation.note, updatedAt: record.adminEscalation.updatedAt } : null,
    preferredTimes: (record.preferredTimes ?? []).map((item) => ({
      startsAt: item.startsAt,
      endsAt: item.endsAt,
    })),
    proposedStartsAt: record.proposedStartsAt ?? null,
    proposedEndsAt: record.proposedEndsAt ?? null,
    scheduledAt: record.scheduledAt ?? null,
    scheduledEndsAt: record.scheduledEndsAt ?? null,
    status: record.status,
    version: record.version,
    completedAt: record.completedAt,
    createdAt: record.createdAt,
    ...(scope !== 'admin' && record.status === 'requested' && lastEvent?.responseBy ? { responseBy: lastEvent.responseBy } : {}),
    lastAction: scope !== 'admin' && lastEvent
      ? {
          action: lastEvent.action,
          note: lastEvent.note,
          at: lastEvent.at,
        }
      : null,
  };
}

// Clinical status is read through a consultation that the user can access.
// No other health cases or health profile details are exposed.
async function clinicalContext(req) {
  const params = parse(
    z.object({
      slotId: objectId,
      bookingId: objectId,
    }),
    req.params,
  );

  const { record } = await getConsultation(
    req.user,
    params.slotId,
    params.bookingId,
  );

  if (record.status !== 'completed' || !record.sharedCase) {
    throw new AppError(
      'A completed consultation with a shared health case is required.',
      409,
    );
  }

  const healthCase = await findHealthCase(record.patientId, record.sharedCase.caseId);

  if (!healthCase) {
    throw new AppError('The linked health case was not found.', 404);
  }

  return { record, healthCase };
}

function publicClinical(record, healthCase) {
  return {
    title: record.sharedCase.title,
    status: healthCase.status,
    clinicalStatus: healthCase.clinicalStatus,
    version: healthCase.version,
  };
}

router.get('/clinical/:slotId/:bookingId', async (req, res) => {
  const { record, healthCase } = await clinicalContext(req);

  return send(res, {
    case: publicClinical(record, healthCase),
  });
});

router.post(
  '/clinical/:slotId/:bookingId',
  requireRoles('doctor'),
  validateRequest(
    z
      .object({
        version,
        clinicalStatus: z.enum(['active', 'resolved']),
        note: z.string().trim().min(10).max(2000),
      })
      .strict(),
  ),
  async (req, res) => {
    const { record, healthCase } = await clinicalContext(req);
    const input = req.validatedBody;

    if (
      String(req.user._id) !== record.doctorId ||
      record.patientId === record.doctorId
    ) {
      throw new AppError(
        'Only the assigned doctor can update this clinical status.',
        403,
      );
    }

    if (healthCase.status !== 'open') {
      throw new AppError('A closed case cannot be clinically updated.', 409);
    }

    if (healthCase.clinicalStatus === input.clinicalStatus) {
      throw new AppError('The case already has this clinical status.', 409);
    }

    const updated = await reviewHealthCase(record.patientId, healthCase._id, input.version, {
      doctor: String(req.user._id), slot: record.slotId, bookingId: record.bookingId,
      fromStatus: healthCase.clinicalStatus, toStatus: input.clinicalStatus, note: input.note, recordedAt: new Date(),
    });

    if (!updated) {
      throw new AppError(
        'The health case changed. Refresh before updating it.',
        409,
      );
    }

    return send(res, {
      case: publicClinical(record, updated),
    });
  },
);

router.get('/home-visits/fee', (_req, res) => send(res, { amountMinor: homeVisitFeeMinor(), currency: 'PKR' }));

// Patients can find approved, active doctors in the visit city.
router.get('/home-visits/doctors', async (req, res) => {
  const query = parse(
    z
      .object({
        city: z.string().trim().min(2).max(100),
        q: z.string().trim().max(100).optional().default(''),
      })
      .strict(),
    req.query,
  );

  const { records } = await discoverDoctors({
    city: query.city, name: query.q, excludeUser: req.user._id, limit: 20,
  });
  const doctors = records.map(({ userId, professionalName, city, specialty }) => ({
    id: userId, name: professionalName, city, specialty,
  }));

  return send(res, { doctors });
});

router.get('/home-visits', async (req, res) => {
  const query = parse(
    z
      .object({
        scope: z.enum(['patient', 'doctor', 'admin']).default('patient'),
        page: z.string().regex(/^[1-9]\d*$/).default('1'),
        view: z.literal('oversight').optional(),
        search: z.string().trim().max(100).optional(),
        city: z.string().trim().max(100).optional(),
        doctor: objectId.optional(),
        status: z.enum(['requested','time_proposed','scheduled','in_progress','completed','cancelled','rejected','expired','assigned','accepted']).optional(),
        queue: z.enum(['today','waiting','upcoming','issues']).optional(),
        from: z.iso.date().optional(),
        to: z.iso.date().optional(),
      })
      .strict(),
    req.query,
  );

  const page = Number(query.page);

  if (!Number.isSafeInteger(page) || page > 100000) {
    throw new AppError('Invalid page.', 400);
  }

  if (
    query.scope !== 'patient' &&
    !req.user.roles.includes(query.scope)
  ) {
    throw new AppError('You cannot access this home-visit workspace.', 403);
  }

  const filter =
    query.scope === 'patient'
      ? { patient: req.user._id }
      : query.scope === 'doctor'
        ? { doctor: req.user._id }
        : {};

  const limit = 12;

  if (query.view === 'oversight') {
    if (query.scope !== 'admin') throw new AppError('Administrator access is required.', 403);
    if (query.from && query.to && query.from > query.to) throw new AppError('Choose an end date after the start date.', 400);
    await expireHomeVisits(new Date(), filter);
    const { records, total, counts, cities, doctors } = await listOversightVisits({
      search: query.search ?? '', city: query.city ?? '', doctor: query.doctor ?? '',
      status: query.status ?? '', queue: query.queue ?? '', from: query.from, to: query.to, page, limit,
    });
    return send(res, { counts, cities, doctors, pagination: { page, total, totalPages: Math.ceil(total / limit) },
      records: records.map((record) => ({
        ...publicVisit(record, 'admin'),
        timeline: (record.events ?? []).map(({ action, at }) => ({ action, at })),
      })),
    });
  }

  await expireHomeVisits(new Date(), filter);
  const { records, total } = await listVisits(filter, { page, limit });

  return send(res, {
    records: records.map((record) => publicVisit(record, query.scope)),
    pagination: {
      page,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

const preferredTimeSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
  })
  .strict()
  .superRefine((item, context) => {
    const startsAt = Date.parse(item.startsAt);
    const endsAt = Date.parse(item.endsAt);

    if (endsAt - startsAt !== VISIT_DURATION_MS) {
      context.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'Each preferred visit time must be one hour long.',
      });
    }

    const now = Date.now();

    if (startsAt < now + BOOKING_NOTICE_MS) {
      context.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Choose a time at least 30 minutes in the future.',
      });
    }

    if (startsAt > now + MAX_BOOKING_WINDOW_MS) {
      context.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Choose a time within the next 60 days.',
      });
    }
  });

router.post('/home-visits/nearest-doctors', validateRequest(z.object({
  city: z.string().trim().min(2).max(100),
  location: coordinatesSchema,
  preferredTimes: z.array(preferredTimeSchema).min(1).max(3),
}).strict()), async (req, res) => {
  const doctors = await nearestHomeVisitDoctors(req.user._id, req.validatedBody);
  return send(res, { doctors });
});

router.post(
  '/home-visits',
  validateRequest(
    z
      .object({
        creationKey: z.string().uuid(),
        expectedFeeMinor: z.number().int().min(0).max(10000000).optional(),
        doctorId: objectId.optional(),
        matchLocation: coordinatesSchema.optional(),
        city: z.string().trim().min(2).max(100),
        address: z.string().trim().min(10).max(500),
        contactPhone: z.string().trim().regex(/^\+?[0-9]{7,15}$/),
        reason: z.string().trim().min(10).max(2000),
        preferredTimes: z.array(preferredTimeSchema).min(1).max(3),
      })
      .strict()
      .superRefine((input, context) => {
        if (Boolean(input.doctorId) === Boolean(input.matchLocation)) {
          context.addIssue({
            code: 'custom',
            path: ['doctorId'],
            message: 'Choose a specific doctor or request the nearest available doctor.',
          });
        }

        const uniqueStarts = new Set(
          input.preferredTimes.map((item) => Date.parse(item.startsAt)),
        );

        if (uniqueStarts.size !== input.preferredTimes.length) {
          context.addIssue({
            code: 'custom',
            path: ['preferredTimes'],
            message: 'Preferred times must be different.',
          });
        }
      }),
  ),
  async (req, res) => {
    const input = req.validatedBody;

    if (String(req.user._id) === input.doctorId) {
      throw new AppError(
        'You cannot book yourself as your home-visit doctor.',
        403,
      );
    }

    let record = await findVisitByCreationKey(req.user._id, input.creationKey);
    if (!record) {
      let doctorId = input.doctorId;
      if (input.matchLocation) {
        const [nearest] = await nearestHomeVisitDoctors(req.user._id, { ...input, location: input.matchLocation });
        if (!nearest) throw new AppError('No eligible doctor is available for these times.', 409);
        doctorId = nearest.id;
      }
      const profile = await getEligibleDoctor(doctorId, input.city);
      record = await createVisit(req.user, profile, { ...input, doctorId }, [{
        actor: String(req.user._id), action: 'requested', at: new Date(),
        note: input.matchLocation ? 'Request offered to the nearest eligible doctor.' : 'Patient selected a doctor and shared preferred times.',
        ...(input.matchLocation && { matchLocation: input.matchLocation, offeredTo: doctorId, responseBy: nextOfferDeadline(input.preferredTimes) }),
      }]);
    }
    if (!record) throw new AppError('The home visit fee changed. Refresh to see the current fee.', 409);

    const samePreferredTimes =
      record.preferredTimes?.length === input.preferredTimes.length &&
      record.preferredTimes.every((time, index) =>
        time.startsAt.getTime() === Date.parse(input.preferredTimes[index].startsAt) &&
        time.endsAt.getTime() === Date.parse(input.preferredTimes[index].endsAt),
      );

    const samePayload =
      (input.matchLocation ? record.events?.[0]?.matchLocation?.latitude === input.matchLocation.latitude &&
        record.events?.[0]?.matchLocation?.longitude === input.matchLocation.longitude :
        !record.events?.[0]?.matchLocation && String(record.doctor) === input.doctorId) &&
      record.city === input.city &&
      record.address === input.address &&
      record.contactPhone === input.contactPhone &&
      record.reason === input.reason &&
      (input.expectedFeeMinor === undefined || record.feeMinor === input.expectedFeeMinor) &&
      samePreferredTimes;

    if (!samePayload) {
      throw new AppError(
        'This request key belongs to different information.',
        409,
      );
    }

    return send(res, { record: publicVisit(record) }, 201);
  },
);

const actionSchema = z
  .object({
    version,
    action: z.enum([
      'accept_time',
      'propose_time',
      'confirm_time',
      'decline_proposal',
      'reject',
      'cancel',
      'start',
      'complete',

      // Compatibility for visits created before this workflow.
      'accept',
    ]),
    preferredTimeIndex: z.number().int().min(0).max(2).optional(),
    startsAt: z.string().datetime({ offset: true }).optional(),
    note: z.string().trim().max(2000).optional().default(''),
  })
  .strict();

router.post(
  '/home-visits/:visitId/action',
  validateRequest(actionSchema),
  async (req, res) => {
    const visitId = parse(objectId, req.params.visitId).toLowerCase();
    const input = req.validatedBody;
    const userId = String(req.user._id);

    const scope = { id: visitId, participant: req.user._id };
    await expireHomeVisits(new Date(), scope);
    const record = await findVisit(scope);

    if (!record) {
      throw new AppError('Home visit not found.', 404);
    }

    const isPatient = String(record.patient) === userId;
    const isAssignedDoctor =
      String(record.doctor) === userId &&
      req.user.roles.includes('doctor') &&
      String(record.patient) !== userId;

    let nextStatus = record.status;
    const changes = {};
    let eventNote = input.note;

    if (input.action === 'accept_time') {
      if (!isAssignedDoctor || record.status !== 'requested') {
        throw new AppError(
          'Only the selected doctor can accept a pending request.',
          403,
        );
      }

      if (
        input.preferredTimeIndex === undefined ||
        input.preferredTimeIndex >= record.preferredTimes.length
      ) {
        throw new AppError('Choose one of the patient preferred times.', 400);
      }

      const preferred = record.preferredTimes[input.preferredTimeIndex];
      assertBookableTime(preferred.startsAt, preferred.endsAt);
      await assertDoctorHasNoConflict(
        record.doctor,
        preferred.startsAt,
        preferred.endsAt,
        record._id,
        record.patient,
      );

      nextStatus = 'scheduled';
      changes.scheduledAt = preferred.startsAt;
      changes.scheduledEndsAt = preferred.endsAt;
      changes.proposedStartsAt = null;
      changes.proposedEndsAt = null;
      eventNote = 'Doctor confirmed one of the patient preferred times.';
    } else if (input.action === 'propose_time') {
      if (!isAssignedDoctor || !['requested', 'scheduled', 'time_proposed'].includes(record.status)) {
        throw new AppError(
          'Only the selected doctor can propose another time before the visit starts.',
          403,
        );
      }

      if (!input.startsAt) {
        throw new AppError('Provide the proposed start time.', 400);
      }

      const startsAt = new Date(input.startsAt);
      const endsAt = new Date(startsAt.getTime() + VISIT_DURATION_MS);

      assertBookableTime(startsAt, endsAt);
      await assertDoctorHasNoConflict(
        record.doctor,
        startsAt,
        endsAt,
        record._id,
        record.patient,
      );

      nextStatus = record.status === 'scheduled' ? 'scheduled' : 'time_proposed';
      changes.proposedStartsAt = startsAt;
      changes.proposedEndsAt = endsAt;
      eventNote = input.note || 'Doctor suggested a different visit time.';
    } else if (input.action === 'confirm_time') {
      if (!isPatient || !['time_proposed', 'scheduled'].includes(record.status) || !record.proposedStartsAt) {
        throw new AppError(
          'Only the patient can confirm the doctor proposed time.',
          403,
        );
      }

      assertBookableTime(record.proposedStartsAt, record.proposedEndsAt);
      await assertDoctorHasNoConflict(
        record.doctor,
        record.proposedStartsAt,
        record.proposedEndsAt,
        record._id,
        record.patient,
      );

      nextStatus = 'scheduled';
      changes.scheduledAt = record.proposedStartsAt;
      changes.scheduledEndsAt = record.proposedEndsAt;
      changes.proposedStartsAt = null;
      changes.proposedEndsAt = null;
      eventNote = 'Patient confirmed the doctor proposed time.';
    } else if (input.action === 'decline_proposal') {
      if (!isPatient || !['time_proposed', 'scheduled'].includes(record.status) || !record.proposedStartsAt) {
        throw new AppError(
          'Only the patient can respond to a proposed time.',
          403,
        );
      }

      nextStatus = record.status === 'scheduled' ? 'scheduled' : 'requested';
      changes.proposedStartsAt = null;
      changes.proposedEndsAt = null;
      eventNote = input.note || 'Patient declined the proposed time.';
    } else if (input.action === 'reject') {
      if (!isAssignedDoctor || record.status !== 'requested') {
        throw new AppError(
          'Only the selected doctor can reject a pending request.',
          403,
        );
      }

      if (input.note.length < 10) {
        throw new AppError('Add a short reason for rejecting the request.', 400);
      }

      if (record.events?.[0]?.matchLocation) {
        if (record.version !== input.version) throw new AppError('The home visit changed. Refresh before trying again.', 409);
        const offer = await offerNextHomeVisitDoctor(record);
        if (!offer) throw new AppError('The home visit changed. Refresh before trying again.', 409);
        return send(res, { record: publicVisit(offer, 'doctor') });
      }
      nextStatus = 'rejected';
    } else if (input.action === 'cancel') {
      if (!isPatient && !isAssignedDoctor) {
        throw new AppError('Only the patient or assigned doctor can cancel this visit.', 403);
      }

      if (
        !['requested', 'time_proposed', 'scheduled', 'assigned', 'accepted'].includes(
          record.status,
        )
      ) {
        throw new AppError('This visit can no longer be cancelled.', 409);
      }

      if (input.note.length < 10) {
        throw new AppError('Add a short cancellation reason.', 400);
      }

      nextStatus = 'cancelled';
    } else if (input.action === 'start') {
      if (!isAssignedDoctor || record.status !== 'scheduled') {
        throw new AppError(
          'Only the selected doctor can start a scheduled visit.',
          403,
        );
      }

      const now = Date.now();
      const start = new Date(record.scheduledAt).getTime();
      const end = new Date(record.scheduledEndsAt).getTime();

      if (now < start - 15 * 60 * 1000 || now > end) {
        throw new AppError(
          'The visit can be started within 15 minutes before its scheduled time and before it ends.',
          409,
        );
      }

      nextStatus = 'in_progress';
    } else if (input.action === 'complete') {
      if (!isAssignedDoctor) {
        throw new AppError(
          'Only the selected doctor can complete this visit.',
          403,
        );
      }

      const canComplete =
        record.status === 'in_progress' ||
        record.status === 'accepted';

      if (!canComplete) {
        throw new AppError(
          'Start the scheduled visit before completing it.',
          409,
        );
      }

      if (input.note.length < 10) {
        throw new AppError('Add a brief visit completion note.', 400);
      }

      nextStatus = 'completed';
      changes.completionNote = input.note;
      changes.completedAt = new Date();
    } else if (input.action === 'accept') {
      if (!isAssignedDoctor || record.status !== 'assigned') {
        throw new AppError(
          'This legacy request is not ready for acceptance.',
          409,
        );
      }

      // Keeps older assigned requests usable after the new workflow is enabled.
      nextStatus = 'accepted';
    }

    const responseBy = nextStatus === 'requested' && record.events?.[0]?.matchLocation ? nextOfferDeadline(record.preferredTimes) : null;
    const updated = await changeVisit(record, input.version, nextStatus, changes, {
      actor: userId, action: input.action, note: eventNote, at: new Date(), ...(responseBy && { responseBy }),
    });
    if (!updated) {
      throw new AppError('The home visit changed. Refresh before trying again.', 409);
    }
    return send(res, { record: publicVisit(updated) });
  },
);

export default router;
