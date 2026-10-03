import mongoose from 'mongoose';
import { DOCTOR_SPECIALTY_VALUES } from '../constants/doctorSpecialties.js';

const reviewSchema = new mongoose.Schema(
  {
    applicationVersion: {
      type: Number,
      required: true,
      min: 1,
    },

    decision: {
      type: String,
      enum: ['approved', 'rejected'],
      required: true,
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    reviewedAt: {
      type: Date,
      required: true,
    },

    // Feedback that the applicant is allowed to see.
    feedback: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },

    // Administrative verification notes stay private.
    verificationNotes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
      select: false,
    },
  },
  {
    _id: false,
  },
);

const doctorProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      immutable: true,
    },

    professionalName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    registrationNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 60,
    },

    specialty: {
      type: String,
      enum: DOCTOR_SPECIALTY_VALUES,
      required: true,
    },

    qualification: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 200,
    },

    experienceYears: {
      type: Number,
      required: true,
      min: 0,
      max: 70,
      validate: {
        validator: Number.isInteger,
        message: 'Experience must be a whole number of years.',
      },
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },

    city: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    workplace: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },

    biography: {
      type: String,
      required: true,
      trim: true,
      minlength: 30,
      maxlength: 1500,
    },

    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      required: true,
    },

    // Review requests must identify the exact application version.
    applicationVersion: {
      type: Number,
      default: 1,
      min: 1,
      required: true,
    },

    submittedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },

    reviewHistory: {
      type: [reviewSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  },
);

// Keep the admin review queue ordered and searchable by status.
doctorProfileSchema.index({ status: 1, submittedAt: -1 });

// Pending claims do not reserve a registration number indefinitely.
// Only one approved profile may hold a registration number.
doctorProfileSchema.index(
  { registrationNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: 'approved',
    },
  },
);

const DoctorProfile = mongoose.model(
  'DoctorProfile',
  doctorProfileSchema,
);

export default DoctorProfile;