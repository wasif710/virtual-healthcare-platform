import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';

import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { rotateCsrfToken } from '../middleware/csrfProtection.js';
import { resolveUserAccess } from './accessService.js';

let dummyHashPromise;

function getDummyPasswordHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2
      .hash(randomBytes(32).toString('hex'), {
        type: argon2.argon2id,
      })
      .catch((error) => {
        dummyHashPromise = undefined;
        throw error;
      });
  }

  return dummyHashPromise;
}

export function toPublicUser(user) {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    roles: [...user.roles],
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export async function registerUser({ fullName, email, password }) {
  await User.init();

  const existingUser = await User.exists({ email });

  if (existingUser) {
    throw new AppError(
      'An account with this email already exists. Please log in.',
      409,
    );
  }

  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
  });

  try {
    return await User.create({
      fullName,
      email,
      passwordHash,
      roles: ['user'],
      accountStatus: 'active',
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(
        'An account with this email already exists. Please log in.',
        409,
      );
    }

    throw error;
  }
}

export async function verifyCredentials({ email, password }) {
  const user = await User.findOne({ email })
    .select('+passwordHash +sessionVersion')
    .lean();

  const hasPasswordHash =
    typeof user?.passwordHash === 'string' &&
    user.passwordHash.startsWith('$argon2');

  const passwordHash = hasPasswordHash
    ? user.passwordHash
    : await getDummyPasswordHash();

  const passwordMatches = await argon2.verify(
    passwordHash,
    password,
  );

  if (!user || !hasPasswordHash || !passwordMatches) {
    throw new AppError('Email or password is incorrect.', 401);
  }

  if (
    user.accountStatus !== 'active' ||
    !Number.isInteger(user.sessionVersion)
  ) {
    throw new AppError(
      'Your account is not available for login. Please contact support.',
      403,
    );
  }

  return resolveUserAccess(user);
}

export function destroyLoginSession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session) {
      resolve();
      return;
    }

    req.session.destroy((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

export async function createLoginSession(req, user) {
  await new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });

  try {
    req.session.userId = user._id.toString();
    req.session.sessionVersion = user.sessionVersion;

    const csrfToken = rotateCsrfToken(req);
    const lastLoginAt = new Date();

    const updateResult = await User.updateOne(
      {
        _id: user._id,
        accountStatus: 'active',
        sessionVersion: user.sessionVersion,
      },
      {
        $set: { lastLoginAt },
      },
    );

    if (updateResult.matchedCount !== 1) {
      throw new AppError(
        'Your account access changed. Please log in again.',
        401,
      );
    }

    await new Promise((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    user.lastLoginAt = lastLoginAt;

    return {
      user: toPublicUser(user),
      csrfToken,
    };
  } catch (error) {
    await destroyLoginSession(req);
    throw error;
  }
}