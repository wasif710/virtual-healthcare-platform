import mongoose from 'mongoose';

import ConsultationSlot from '../models/ConsultationSlot.js';
import DoctorProfile from '../models/DoctorProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';

import {
  BOOKING_NOTICE_MS,
  PUBLISH_WINDOW_MS,
  SLOT_DURATION_MS,
} from '../constants/appointmentRules.js';

function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new AppError('Invalid record ID.', 400);
  }

  return new mongoose.Types.ObjectId(value);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toSlot(slot) {
  return {
    id: slot._id.toString(),
    doctorId: slot.doctor.toString(),
    doctorProfileId: slot.doctorProfile.toString(),
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    mode: slot.mode,
    feePkr: slot.feePkr,
    currency: 'PKR',
    clinicAddress: slot.clinicAddress,
    status: slot.status,
  };
}

async function approvedProfileForUser(userId) {
  const profile = await DoctorProfile.findOne({
    user: userId,
    status: 'approved',
  }).lean();

  if (!profile) {
    throw new AppError('Approved doctor access is required.', 403);
  }

  const active = await User.exists({
    _id: userId,
    accountStatus: 'active',
  });

  if (!active) {
    throw new AppError('This doctor account is unavailable.', 409);
  }

  return profile;
}

async function availableDoctor(profileId) {
  const profile = await DoctorProfile.findOne({
    _id: objectId(profileId),
    status: 'approved',
  }).lean();

  if (!profile) {
    throw new AppError('Doctor not found.', 404);
  }

  const active = await User.exists({
    _id: profile.user,
    accountStatus: 'active',
  });

  if (!active) {
    throw new AppError('This doctor is currently unavailable.', 404);
  }

  return profile;
}

export async function searchDoctors({ specialty, city, page, limit }) {
  const filter = { status: 'approved' };

  if (specialty) {
    filter.specialty = specialty;
  }

  if (city) {
    filter.city = {
      $regex: escapeRegex(city),
      $options: 'i',
    };
  }

  // Filter inactive accounts before pagination.
  const [result] = await DoctorProfile.aggregate([
    { $match: filter },
    {
      $lookup: {
        from: User.collection.name,
        localField: 'user',
        foreignField: '_id',
        as: 'account',
      },
    },
    { $unwind: '$account' },
    { $match: { 'account.accountStatus': 'active' } },
    {
      $facet: {
        doctors: [
          { $sort: { professionalName: 1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              userId: { $toString: '$user' },
              professionalName: 1,
              specialty: 1,
              qualification: 1,
              experienceYears: 1,
              city: 1,
              workplace: 1,
              biography: 1,
            },
          },
        ],
        count: [{ $count: 'total' }],
      },
    },
  ]);

  const total = result.count[0]?.total || 0;

  return {
    doctors: result.doctors,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getAvailableSlots(profileId, { page, limit }) {
  const profile = await availableDoctor(profileId);

  const filter = {
    doctorProfile: profile._id,
    doctor: profile.user,
    status: 'available',
    activeBooking: null,
    startsAt: {
      $gte: new Date(Date.now() + BOOKING_NOTICE_MS),
    },
  };

  const [slots, total] = await Promise.all([
    ConsultationSlot.find(filter)
      .sort({ startsAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ConsultationSlot.countDocuments(filter),
  ]);

  return {
    doctor: {
      id: profile._id.toString(),
      userId: profile.user.toString(),
      professionalName: profile.professionalName,
      specialty: profile.specialty,
    },
    slots: slots.map(toSlot),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function publishSlots(userId, input) {
  await ConsultationSlot.init();

  const profile = await approvedProfileForUser(userId);
  const results = [];

  // Each slot is independent. Return an explicit result for every time.
  for (const requested of input.slots) {
    const startsAt = new Date(requested.startsAt);
    const now = Date.now();

    if (
      startsAt.getTime() < now + BOOKING_NOTICE_MS ||
      startsAt.getTime() > now + PUBLISH_WINDOW_MS
    ) {
      results.push({
        startsAt: startsAt.toISOString(),
        outcome: 'not-published',
        message: 'This time is outside the publishing window.',
      });
      continue;
    }

    try {
      const slot = await ConsultationSlot.create({
        doctor: userId,
        doctorProfile: profile._id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + SLOT_DURATION_MS),
        mode: requested.mode,
        feePkr: requested.feePkr,
        clinicAddress: requested.clinicAddress,
        status: 'available',
      });

      results.push({
        startsAt: startsAt.toISOString(),
        outcome: 'published',
        slot: toSlot(slot),
      });
    } catch (error) {
      if (error.code === 11000) {
        results.push({
          startsAt: startsAt.toISOString(),
          outcome: 'already-exists',
          message: 'A slot already exists for this time. Check your schedule.',
        });
        continue;
      }

      throw new AppError(
        'Publishing was interrupted. Some slots may have saved. Refresh your schedule before trying again.',
        500,
      );
    }
  }

  return { results };
}

export async function getDoctorSchedule(userId, { page, limit }) {
  await approvedProfileForUser(userId);

  const filter = {
    doctor: userId,
    endsAt: { $gt: new Date() },
  };

  const [slots, total] = await Promise.all([
    ConsultationSlot.find(filter)
      .populate('activeBooking.user', 'fullName')
      .sort({ startsAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ConsultationSlot.countDocuments(filter),
  ]);

  return {
    slots: slots.map((slot) => ({
      ...toSlot(slot),
      booking: slot.activeBooking
        ? {
            id: slot.activeBooking._id.toString(),
            userId: slot.activeBooking.user?._id.toString() || null,
            fullName:
              slot.activeBooking.user?.fullName || 'Account unavailable',
            reason: slot.activeBooking.reason,
            bookedAt: slot.activeBooking.bookedAt,
          }
        : null,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function withdrawSlot(userId, slotId) {
  const slot = await ConsultationSlot.findOneAndUpdate(
    {
      _id: objectId(slotId),
      doctor: userId,
      status: 'available',
      activeBooking: null,
      startsAt: { $gt: new Date() },
    },
    {
      $set: { status: 'withdrawn' },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!slot) {
    throw new AppError(
      'Only your future, unbooked slots can be withdrawn. Refresh your schedule.',
      409,
    );
  }

  return { slot: toSlot(slot) };
}

export async function bookSlot(userId, slotId, input) {
  await ConsultationSlot.init();

  const id = objectId(slotId);
  const current = await ConsultationSlot.findById(id).lean();

  if (!current) {
    throw new AppError('Slot not found.', 404);
  }

  if (current.doctor.toString() === userId.toString()) {
    throw new AppError('You cannot book your own consultation slot.', 403);
  }

  await approvedProfileForUser(current.doctor);

  const bookingId = new mongoose.Types.ObjectId();

  try {
    // The availability condition is checked again during the write.
    const booked = await ConsultationSlot.findOneAndUpdate(
      {
        _id: id,
        status: 'available',
        activeBooking: null,
        startsAt: {
          $gte: new Date(Date.now() + BOOKING_NOTICE_MS),
        },
      },
      {
        $set: {
          status: 'booked',
          activeBooking: {
            _id: bookingId,
            user: userId,
            reason: input.reason,
            bookedAt: new Date(),
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!booked) {
      throw new AppError(
        'This slot is no longer bookable. Refresh and choose another time.',
        409,
      );
    }

    return {
      appointment: {
        ...toSlot(booked),
        bookingId: bookingId.toString(),
        reason: booked.activeBooking.reason,
        bookedAt: booked.activeBooking.bookedAt,
        bookingStatus: 'confirmed',
      },
    };
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(
        'You already have an appointment at this time. Choose another slot.',
        409,
      );
    }

    throw error;
  }
}

export async function cancelBooking(userId, slotId, bookingId, input) {
  const id = objectId(slotId);
  const appointmentId = objectId(bookingId);

  const current = await ConsultationSlot.findOne({
    _id: id,
    status: 'booked',
    'activeBooking._id': appointmentId,
    $or: [
      { doctor: userId },
      { 'activeBooking.user': userId },
    ],
  }).lean();

  if (!current) {
    throw new AppError(
      'This booking is unavailable or you do not have access to it.',
      404,
    );
  }

  const cancelledByDoctor =
    current.doctor.toString() === userId.toString();

  const booking = current.activeBooking;

  // A doctor cancellation withdraws the slot.
  // A user cancellation makes it available for another booking.
  const updated = await ConsultationSlot.findOneAndUpdate(
    {
      _id: id,
      status: 'booked',
      'activeBooking._id': appointmentId,
      startsAt: { $gt: new Date() },
      $or: [
        { doctor: userId },
        { 'activeBooking.user': userId },
      ],
    },
    {
      $set: {
        status: cancelledByDoctor ? 'withdrawn' : 'available',
        activeBooking: null,
      },
      $push: {
        cancellationHistory: {
          bookingId: booking._id,
          user: booking.user,
          reason: booking.reason,
          bookedAt: booking.bookedAt,
          cancelledAt: new Date(),
          cancelledBy: userId,
          cancellationReason: input.cancellationReason,
        },
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!updated) {
    throw new AppError(
      'The booking changed or its start time has passed. Refresh your appointments.',
      409,
    );
  }

  return {
    bookingId,
    bookingStatus: 'cancelled',
    slot: toSlot(updated),
  };
}

export async function getMyAppointments(userId, { page, limit }) {
  const owner = new mongoose.Types.ObjectId(userId.toString());

  const [result] = await ConsultationSlot.aggregate([
    {
      $match: {
        $or: [
          { 'activeBooking.user': owner },
          { 'cancellationHistory.user': owner },
        ],
      },
    },
    {
      $set: {
        entries: {
          $concatArrays: [
            {
              $cond: [
                { $ne: [{ $ifNull: ['$activeBooking', null] }, null] },
                [
                  {
                    bookingId: '$activeBooking._id',
                    user: '$activeBooking.user',
                    reason: '$activeBooking.reason',
                    bookedAt: '$activeBooking.bookedAt',
                    bookingStatus: 'confirmed',
                  },
                ],
                [],
              ],
            },
            {
              $map: {
                input: { $ifNull: ['$cancellationHistory', []] },
                as: 'entry',
                in: {
                  bookingId: '$$entry.bookingId',
                  user: '$$entry.user',
                  reason: '$$entry.reason',
                  bookedAt: '$$entry.bookedAt',
                  bookingStatus: 'cancelled',
                  cancelledAt: '$$entry.cancelledAt',
                  cancellationReason: '$$entry.cancellationReason',
                },
              },
            },
          ],
        },
      },
    },
    { $unwind: '$entries' },
    // Never return another user's booking or cancellation history.
    { $match: { 'entries.user': owner } },
    {
      $facet: {
        appointments: [
          { $sort: { startsAt: -1, 'entries.bookingId': -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $lookup: {
              from: DoctorProfile.collection.name,
              localField: 'doctorProfile',
              foreignField: '_id',
              as: 'profile',
            },
          },
          {
            $project: {
              _id: 0,
              slotId: { $toString: '$_id' },
              bookingId: { $toString: '$entries.bookingId' },
              doctorProfileId: { $toString: '$doctorProfile' },
              professionalName: {
                $ifNull: [
                  { $arrayElemAt: ['$profile.professionalName', 0] },
                  'Doctor unavailable',
                ],
              },
              startsAt: 1,
              endsAt: 1,
              mode: 1,
              feePkr: 1,
              currency: { $literal: 'PKR' },
              clinicAddress: 1,
              reason: '$entries.reason',
              bookedAt: '$entries.bookedAt',
              bookingStatus: '$entries.bookingStatus',
              cancelledAt: '$entries.cancelledAt',
              cancellationReason: '$entries.cancellationReason',
            },
          },
        ],
        count: [{ $count: 'total' }],
      },
    },
  ]);

  const total = result.count[0]?.total || 0;

  return {
    appointments: result.appointments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}