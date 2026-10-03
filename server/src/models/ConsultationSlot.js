import mongoose from 'mongoose';

import {
  CONSULTATION_MODES,
  MAX_CONSULTATION_FEE_PKR,
  SLOT_DURATION_MS,
  SLOT_STATUSES,
} from '../constants/appointmentRules.js';

const bookingSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    // Store a short reason, not the user's complete medical history.
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 1000,
    },

    bookedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    // Each booking receives its own ID, including after a cancellation.
    _id: true,
  },
);

const cancelledBookingSchema = new mongoose.Schema(
  {
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    reason: {
      type: String,
      required: true,
      maxlength: 1000,
    },

    bookedAt: {
      type: Date,
      required: true,
    },

    cancelledAt: {
      type: Date,
      required: true,
    },

    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    cancellationReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
  },
  {
    _id: false,
  },
);

const consultationSlotSchema = new mongoose.Schema(
  {
    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },

    doctorProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorProfile',
      required: true,
      immutable: true,
    },

    startsAt: {
      type: Date,
      required: true,
      immutable: true,
      validate: {
        validator(value) {
          return value.getTime() % SLOT_DURATION_MS === 0;
        },
        message: 'Slots must start on a 30-minute boundary.',
      },
    },

    endsAt: {
      type: Date,
      required: true,
      immutable: true,
    },

    mode: {
      type: String,
      enum: CONSULTATION_MODES,
      required: true,
      immutable: true,
    },

    feePkr: {
      type: Number,
      required: true,
      min: 0,
      max: MAX_CONSULTATION_FEE_PKR,
      immutable: true,
      validate: {
        validator: Number.isInteger,
        message: 'The consultation fee must be a whole number.',
      },
    },

    // Required for an in-person slot; never a patient's home address.
    clinicAddress: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
      immutable: true,
    },

    status: {
      type: String,
      enum: SLOT_STATUSES,
      required: true,
      default: 'available',
    },

    activeBooking: {
      type: bookingSchema,
      default: null,
    },

    cancellationHistory: {
      type: [cancelledBookingSchema],
      default: [],
      select: false,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    collection: 'consultation_slots',
  },
);

// Validate a complete slot before saving it.
// Update operations will also enforce these rules in the service.
consultationSlotSchema.pre('validate', function () {
  if (
    this.startsAt &&
    this.endsAt &&
    this.endsAt.getTime() - this.startsAt.getTime() !== SLOT_DURATION_MS
  ) {
    this.invalidate('endsAt', 'A consultation slot must last 30 minutes.');
  }

  if (this.mode === 'in-person' && !this.clinicAddress?.trim()) {
    this.invalidate(
      'clinicAddress',
      'A clinic address is required for an in-person consultation.',
    );
  }

  if (this.mode === 'online' && this.clinicAddress) {
    this.invalidate(
      'clinicAddress',
      'An online consultation should not include a clinic address.',
    );
  }

  const hasBooking = Boolean(this.activeBooking);

  if ((this.status === 'booked') !== hasBooking) {
    this.invalidate(
      'activeBooking',
      'The slot status and active booking must agree.',
    );
  }

  if (
    this.activeBooking &&
    this.doctor &&
    this.activeBooking.user.toString() === this.doctor.toString()
  ) {
    this.invalidate(
      'activeBooking',
      'Doctors cannot book their own consultation slots.',
    );
  }
});

// A doctor cannot publish two slots at the same time.
consultationSlotSchema.index(
  { doctor: 1, startsAt: 1 },
  { unique: true },
);

// A user cannot hold simultaneous bookings with different doctors.
consultationSlotSchema.index(
  { 'activeBooking.user': 1, startsAt: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: 'booked',
    },
  },
);

consultationSlotSchema.index({ status: 1, startsAt: 1 });

const ConsultationSlot = mongoose.model(
  'ConsultationSlot',
  consultationSlotSchema,
);

export default ConsultationSlot;