import { doctorApplications, findDoctorProfile, reviewDoctorProfile, saveDoctorApplication, updateApprovedProfile } from './doctorProfileStore.js';
import { isActiveAccount } from './accountStore.js';
import { AppError } from '../utils/AppError.js';

// Explicit response fields keep internal verification notes private.
function toApplication(profile, includePrivateNotes = false) {
  return {
    id: profile._id.toString(),
    userId: profile.user.toString(),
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
    profileEditVersion: profile.profileEditVersion,
    visitPracticeLocation: profile.visitPracticeLocation,
    submittedAt: new Date(profile.submittedAt),
    reviewHistory: profile.reviewHistory.map((review) => ({
      applicationVersion: review.applicationVersion,
      decision: review.decision,
      reviewedAt: new Date(review.reviewedAt),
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
  const profile = await findDoctorProfile({ userId });

  return profile ? toApplication(profile) : null;
}

export async function editProfessionalProfile(user, input) {
  const updated = await updateApprovedProfile(user, input);
  if (!updated) throw new AppError('The approved profile changed. Reload it before saving.', 409);
  return toApplication(updated);
}

export async function submitApplication(userId, input) {
  const existing = await findDoctorProfile({ userId });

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

  const saved = await saveDoctorApplication(userId, input, existing);
  if (!saved) {
    throw new AppError(existing
      ? 'Your application changed. Refresh before trying again.'
      : 'An application already exists for your account. Refresh the page.', 409);
  }
  return { created: !existing, application: toApplication(saved) };
}

export async function listApplications({ status, page, limit }) {
  const { records, total } = await doctorApplications({ status, page, limit });
  return {
    applications: records.map((application) => ({
      ...toApplication(application, true),
      applicant: {
        fullName: application.applicantName,
        email: application.applicantEmail,
        accountStatus: application.applicantStatus,
      },
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function reviewApplication(applicationId, reviewerId, input) {
  validateApplicationId(applicationId);

  const profile = await findDoctorProfile({ id: applicationId });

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

  const applicantIsActive = await isActiveAccount(profile.user);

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
    const updated = await reviewDoctorProfile(profile, review);

    if (!updated) {
      throw new AppError(
        'Another review changed this application. Refresh the queue.',
        409,
      );
    }

    return toApplication(updated, true);
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'unique_approved_registration') {
      throw new AppError(
        'This registration number already belongs to an approved profile.',
        409,
      );
    }

    throw error;
  }
}
