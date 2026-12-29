import { auditAdministratorAction } from '../middleware/auditAdministratorAction.js';
import { Router } from 'express';
import { z } from 'zod';

import { createEmergencyRequest, findEmergencyRequest, listEmergencyRequests, transitionEmergencyRequest } from '../services/emergencyStore.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

router.use(requireAuth);
router.use(csrfProtection);
router.use(auditAdministratorAction('emergency.simulation'));

const statuses = [
  'requested',
  'dispatched',
  'arrived',
  'completed',
  'cancelled',
  'rejected',
];

const dateFilter = z.string().date();

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new AppError('Invalid request parameters.', 400);
  }

  return result.data;
}

function publicRecord(record) {
  return {
    id: String(record._id),
    patientName: record.patientName,
    contactPhone: record.contactPhone,
    city: record.city,
    address: record.address,
    description: record.description,
    status: record.status,
    unitReference: record.unitReference,
    simulation: true,
    version: record.version,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    events: (record.events || []).map((event) => ({
      status: event.status,
      note: event.note,
      at: event.at,
    })),
  };
}

router.get('/', async (req, res) => {
  const query = parse(
    z.object({
      scope: z.enum(['patient', 'admin']).default('patient'),
      status: z.enum(['all', ...statuses]).default('all'),
      page: z.string().regex(/^[1-9]\d*$/).default('1'),
      group: z.enum(['active', 'new', 'progress', 'closed']).optional(),
      search: z.string().trim().max(100).optional(),
      city: z.string().trim().max(100).optional(),
      from: dateFilter.optional(),
      to: dateFilter.optional(),
    }).strict(),
    req.query,
  );

  if (
    query.scope === 'admin' &&
    !req.user.roles.includes('admin')
  ) {
    throw new AppError('Administrator access is required.', 403);
  }

  const page = Number(query.page);

  if (!Number.isSafeInteger(page) || page > 100000) {
    throw new AppError('Invalid page.', 400);
  }
  if (query.from && query.to && query.from > query.to) {
    throw new AppError('From date must be on or before To date.', 400);
  }

  const limit = 12;
  const { records, total, counts } = await listEmergencyRequests({
    patient: query.scope === 'patient' ? req.user._id : undefined,
    oversight: query.scope === 'admin',
    group: query.group,
    search: query.search,
    city: query.city,
    from: query.from,
    to: query.to,
    status: query.status === 'all' ? undefined : query.status,
    page,
    limit,
  });

  return res.json({
    success: true,
    data: {
      records: records.map(publicRecord),
      ...(counts && { counts }),
      pagination: {
        page,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
});

router.post(
  '/',
  validateRequest(
    z.object({
      creationKey: z.string().uuid(),
      contactPhone: z.string().trim().regex(/^\+?[0-9]{7,15}$/),
      city: z.string().trim().min(2).max(100),
      address: z.string().trim().min(10).max(500),
      description: z.string().trim().min(10).max(2000),
    }).strict(),
  ),
  async (req, res) => {
    const input = req.validatedBody;

    const record = await createEmergencyRequest(input, req.user);

    const samePayload = [
      'contactPhone',
      'city',
      'address',
      'description',
    ].every((field) => record[field] === input[field]);

    if (!samePayload) {
      throw new AppError(
        'This request key belongs to different information.',
        409,
      );
    }

    return res.json({
      success: true,
      data: { record: publicRecord(record) },
    });
  },
);

router.post(
  '/:requestId/action',
  validateRequest(
    z.object({
      version: z.number().int().min(1),
      action: z.enum([
        'dispatch',
        'arrive',
        'complete',
        'cancel',
        'reject',
      ]),
      unitReference: z.string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9][A-Z0-9-]{1,39}$/)
        .optional(),
      note: z.string().trim().min(10).max(1000),
    }).strict(),
  ),
  async (req, res) => {
    const requestId = parse(
      z.string().regex(/^[a-f0-9]{24}$/i),
      req.params.requestId,
    );

    const input = req.validatedBody;
    const isAdmin = req.user.roles.includes('admin');

    const record = await findEmergencyRequest(requestId, isAdmin ? undefined : req.user._id);

    if (!record) {
      throw new AppError('Emergency request not found.', 404);
    }

    let nextStatus;
    const changes = {};

    if (input.action === 'cancel') {
      const ownRequest = String(record.patient) === String(req.user._id);

      if (!isAdmin && !ownRequest) {
        throw new AppError('You cannot cancel this request.', 403);
      }

      const allowed = isAdmin
        ? ['requested', 'dispatched', 'arrived']
        : ['requested'];

      if (!allowed.includes(record.status)) {
        throw new AppError(
          'This request cannot be cancelled from its current status.',
          409,
        );
      }

      nextStatus = 'cancelled';
      changes.unitBusy = false;
    } else {
      if (!isAdmin) {
        throw new AppError('Administrator access is required.', 403);
      }

      const transitions = {
        dispatch: { from: 'requested', to: 'dispatched' },
        arrive: { from: 'dispatched', to: 'arrived' },
        complete: { from: 'arrived', to: 'completed' },
        reject: { from: 'requested', to: 'rejected' },
      };

      const transition = transitions[input.action];

      if (record.status !== transition.from) {
        throw new AppError(
          'This action does not match the current request status.',
          409,
        );
      }

      nextStatus = transition.to;

      if (input.action === 'dispatch') {
        if (!input.unitReference) {
          throw new AppError('Enter a unit reference.', 400);
        }

        changes.unitReference = input.unitReference;
        changes.unitBusy = true;
      }

      if (input.action === 'complete' || input.action === 'reject') {
        changes.unitBusy = false;
      }
    }

    let updated;
    try {
      updated = await transitionEmergencyRequest(record, { ...changes, status: nextStatus }, input.version, {
        actor: req.user._id, status: nextStatus, note: input.note, at: new Date(),
      });
    } catch (error) {
      if (error.code === 11000 || (error.code === '23505' && error.constraint === 'emergency_busy_unit')) {
        throw new AppError(
          'That unit already has an active dispatch request. Choose another unit.',
          409,
          'SIMULATION_UNIT_BUSY',
        );
      }
      throw error;
    }

    if (!updated) {
      throw new AppError(
        'The request changed. Refresh before trying again.',
        409,
      );
    }

    return res.json({
      success: true,
      data: { record: publicRecord(updated) },
    });
  },
);

export default router;
