import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowRight } from 'lucide-react';

import AuthLayout from '../../components/auth/AuthLayout.jsx';
import AuthField from '../../components/auth/AuthField.jsx';
import { useAuth } from '../../hooks/useAuth.js';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [values, setValues] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const formRef = useRef(null);
  const errorRef = useRef(null);
  const submissionInProgress = useRef(false);

  useEffect(() => {
    document.title = 'Create account | Virtual Healthcare Platform';
  }, []);

  useEffect(() => {
    if (formError) {
      errorRef.current?.focus();
    }
  }, [formError]);

  function handleChange(event) {
    const { name, value } = event.target;

    setValues((previous) => ({
      ...previous,
      [name]: value,
    }));

    setFieldErrors((previous) => ({
      ...previous,
      [name]: undefined,
    }));

    setFormError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (submissionInProgress.current) return;

    const fullName = values.fullName.trim();
    const email = values.email.trim().toLowerCase();
    const errors = {};

    if (fullName.length < 2) {
      errors.fullName = 'Full name must contain at least 2 characters.';
    } else if (fullName.length > 100) {
      errors.fullName = 'Full name cannot exceed 100 characters.';
    }

    if (!email) {
      errors.email = 'Enter your email address.';
    } else if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      errors.email = 'Enter a valid email address.';
    }

    // Keep passwords exactly as entered, including spaces.
    if (values.password.length < 12) {
      errors.password = 'Use at least 12 characters for your password.';
    } else if (values.password.length > 128) {
      errors.password = 'Password cannot exceed 128 characters.';
    }

    if (!values.confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (values.confirmPassword !== values.password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errors);
    setFormError('');

    const firstInvalidField = Object.keys(errors)[0];

    if (firstInvalidField) {
      formRef.current?.elements
        .namedItem(firstInvalidField)
        ?.focus();

      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);

    try {
      await register({
        fullName,
        email,
        password: values.password,
        confirmPassword: values.confirmPassword,
      });

      // Carry only non-sensitive information to the login page.
      navigate('/login', {
        replace: true,
        state: {
          registered: true,
          email,
          returnTo: location.state?.returnTo,
        },
      });
    } catch (error) {
      setFieldErrors(error.errors?.fields || {});
      setFormError(
        error.message ||
          'We could not create your account. Please try again.',
      );
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Get started"
      title="Create your account"
      description="Set up your personal account to begin managing your healthcare journey."
      footer={
        <p>
          Already have an account?{' '}
          <Link
            to="/login"
            state={{ returnTo: location.state?.returnTo }}
          >
            Log in
          </Link>
        </p>
      }
    >
      <form
        ref={formRef}
        className="auth-form"
        onSubmit={handleSubmit}
        noValidate
        aria-busy={isSubmitting}
      >
        {formError && (
          <div
            ref={errorRef}
            className="auth-feedback auth-feedback--error"
            role="alert"
            tabIndex={-1}
          >
            {formError}
          </div>
        )}

        <AuthField
          label="Full name"
          name="fullName"
          autoComplete="name"
          placeholder="Enter your full name"
          value={values.fullName}
          onChange={handleChange}
          error={fieldErrors.fullName}
          disabled={isSubmitting}
          maxLength={100}
          required
        />

        <AuthField
          label="Email address"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@example.com"
          value={values.email}
          onChange={handleChange}
          error={fieldErrors.email}
          disabled={isSubmitting}
          maxLength={254}
          required
        />

        <AuthField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="Create a password"
          hint="Use 12–128 characters. A long, unique passphrase works well."
          value={values.password}
          onChange={handleChange}
          error={fieldErrors.password}
          disabled={isSubmitting}
          maxLength={128}
          required
        />

        <AuthField
          label="Confirm password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Enter your password again"
          value={values.confirmPassword}
          onChange={handleChange}
          error={fieldErrors.confirmPassword}
          disabled={isSubmitting}
          maxLength={128}
          required
        />

        <button
          type="submit"
          className="vh-button vh-button--primary auth-form__submit"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <span
                className="spinner-border spinner-border-sm"
                aria-hidden="true"
              />
              Creating account…
            </>
          ) : (
            <>
              Create account
              <ArrowRight size={18} aria-hidden="true" />
            </>
          )}
        </button>

        <p className="auth-form__note">
          You can create an account for everyday wellbeing or future
          care—you do not need a diagnosed condition to join.
        </p>
      </form>
    </AuthLayout>
  );
}