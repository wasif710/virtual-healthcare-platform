import DoctorProfile from '../models/DoctorProfile.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';

// Explicit response fields keep internal verification notes private.
function toApplication(profile, includePrivateNotes = false) {
  return {
    id: profile._id.toString(),
    userId: profile.user._id
      ? profile.user._id.toString()
      : profile.user.toString(),
    professionalName: profile.professionalName,
    registrationNumber: profile.registrationNumber,
    specialty: profile.specialty,
    qualification: profile.qualification,
    experienceYears: profile.experienceYears,
    phone: profile.phone,
    city: profile.city,
    workplace: profile.workplace,
    biography: profile.biography,
    status: profile.status,
    applicationVersion: profile.applicationVersion,
    submittedAt: profile.submittedAt,
    reviewHistory: profile.reviewHistory.map((review) => ({
      applicationVersion: review.applicationVersion,
      decision: review.decision,
      reviewedAt: review.reviewedAt,
      feedback: review.feedback,
      ...(includePrivateNotes
        ? {
            reviewedBy: review.reviewedBy.toString(),
            verificationNotes: review.verificationNotes || '',
          }
        : {}),
    })),
  };
}

function validateApplicationId(id) {
  if (!/^[a-f0-9]{24}$/i.test(id)) {
    throw new AppError('Invalid application ID.', 400);
  }
}

export async function getOwnApplication(userId) {
  const profile = await DoctorProfile.findOne({ user: userId });

  return profile ? toApplication(profile) : null;
}

export async function submitApplication(userId, input) {
  await DoctorProfile.init();

  // Pick allowed fields rather than copying the request into MongoDB.
  const details = {
    professionalName: input.professionalName,
    registrationNumber: input.registrationNumber,
    specialty: input.specialty,
    qualification: input.qualification,
    experienceYears: input.experienceYears,
    phone: input.phone,
    city: input.city,
    workplace: input.workplace,
    biography: input.biography,
  };

  const existing = await DoctorProfile.findOne({ user: userId });

  if (existing?.status === 'approved') {
    throw new AppError(
      'Your profile is already approved. This form cannot replace it.',
      409,
    );
  }

  if (existing?.status === 'pending') {
    throw new AppError(
      'Your application is already awaiting review.',
      409,
    );
  }

  if (existing) {
    // Preserve past decisions when a rejected applicant resubmits.
    const updated = await DoctorProfile.findOneAndUpdate(
      {
        _id: existing._id,
        user: userId,
        status: 'rejected',
        applicationVersion: existing.applicationVersion,
      },
      {
        $set: {
          ...details,
          status: 'pending',
          submittedAt: new Date(),
        },
        $inc: { applicationVersion: 1 },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updated) {
      throw new AppError(
        'Your application changed. Refresh before trying again.',
        409,
      );
    }

    return {
      created: false,
      application: toApplication(updated),
    };
  }

  try {
    const profile = await DoctorProfile.create({
      ...details,
      user: userId,
      status: 'pending',
      applicationVersion: 1,
    });

    return {
      created: true,
      application: toApplication(profile),
    };
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(
        'An application already exists for your account. Refresh the page.',
        409,
      );
    }

    throw error;
  }
}

export async function listApplications({ status, page, limit }) {
  const filter = status === 'all' ? {} : { status };

  const [profiles, total] = await Promise.all([
    DoctorProfile.find(filter)
      .select('+reviewHistory.verificationNotes')
      .populate('user', 'fullName email accountStatus')
      .sort({ submittedAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    DoctorProfile.countDocuments(filter),
  ]);

  return {
    // A missing account must not crash the review queue.
    applications: profiles
      .filter((profile) => profile.user)
      .map((profile) => ({
        ...toApplication(profile, true),
        applicant: {
          fullName: profile.user.fullName,
          email: profile.user.email,
          accountStatus: profile.user.accountStatus,
        },
      })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function reviewApplication(applicationId, reviewerId, input) {
  validateApplicationId(applicationId);
  await DoctorProfile.init();

  const profile = await DoctorProfile.findById(applicationId);

  if (!profile) {
    throw new AppError('Application not found.', 404);
  }

  if (profile.user.toString() === reviewerId.toString()) {
    throw new AppError(
      'You cannot review your own doctor application.',
      403,
    );
  }

  if (
    profile.status !== 'pending' ||
    profile.applicationVersion !== input.applicationVersion
  ) {
    throw new AppError(
      'This application changed or was already reviewed. Refresh the queue.',
      409,
    );
  }

  const applicantIsActive = await User.exists({
    _id: profile.user,
    accountStatus: 'active',
  });

  if (!applicantIsActive) {
    throw new AppError(
      'The applicant must have an active account before review.',
      409,
    );
  }

  const review = {
    applicationVersion: input.applicationVersion,
    decision: input.decision,
    reviewedBy: reviewerId,
    reviewedAt: new Date(),
    feedback: input.feedback,
    verificationNotes: input.verificationNotes,
  };

  try {
    // Decision and review history are written atomically in one document.
    const updated = await DoctorProfile.findOneAndUpdate(
      {
        _id: applicationId,
        status: 'pending',
        applicationVersion: input.applicationVersion,
      },
      {
        $set: { status: input.decision },
        $push: { reviewHistory: review },
      },
      {
        new: true,
        runValidators: true,
      },
    ).select('+reviewHistory.verificationNotes');

    if (!updated) {
      throw new AppError(
        'Another review changed this application. Refresh the queue.',
        409,
      );
    }

    return toApplication(updated, true);
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(
        'This registration number already belongs to an approved profile.',
        409,
      );
    }

    throw error;
  }
}