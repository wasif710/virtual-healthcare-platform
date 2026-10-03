import mongoose from 'mongoose';

// Remove internal fields when a user document is converted for output.
function removePrivateFields(document, result) {
  delete result.passwordHash;
  delete result.sessionVersion;
  delete result.__v;

  return result;
}

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      minlength: [2, 'Full name must contain at least 2 characters.'],
      maxlength: [100, 'Full name cannot exceed 100 characters.'],
    },

    email: {
      type: String,
      required: [true, 'Email address is required.'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email address is too long.'],
      unique: true,
    },

    // Only the password hash is stored, never the original password.
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    // Everyone has personal account access, including doctors.
    roles: {
      type: [
        {
          type: String,
          enum: ['user', 'doctor', 'admin'],
        },
      ],
      default: ['user'],
      validate: {
        validator(roles) {
          return (
            roles.includes('user') &&
            new Set(roles).size === roles.length
          );
        },
        message: 'Roles must include user and cannot contain duplicates.',
      },
    },

    accountStatus: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },

    // Increasing this value will invalidate existing login sessions.
    sessionVersion: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: removePrivateFields,
    },
    toObject: {
      transform: removePrivateFields,
    },
  },
);

const User = mongoose.model('User', userSchema);

export default User;