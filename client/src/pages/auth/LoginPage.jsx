import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowRight } from 'lucide-react';

import AuthLayout from '../../components/auth/AuthLayout.jsx';
import AuthField from '../../components/auth/AuthField.jsx';
import { useAuth } from '../../hooks/useAuth.js';

function getReturnPath(value) {
  // Only allow redirects into our account area.
  if (
    typeof value === 'string' &&
    /^\/account(?:[/?#]|$)/.test(value) &&
    !value.includes('\\')
  ) {
    return value;
  }

  return '/account';
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [values, setValues] = useState({
    email:
      typeof location.state?.email === 'string'
        ? location.state.email
        : '',
    password: '',
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const errorRef = useRef(null);
  const submissionInProgress = useRef(false);

  const accountCreated = location.state?.registered === true;

  useEffect(() => {
    document.title = 'Log in | Virtual Healthcare Platform';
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

    const email = values.email.trim().toLowerCase();
    const errors = {};

    if (!email) {
      errors.email = 'Enter your email address.';
    } else if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      errors.email = 'Enter a valid email address.';
    }

    if (!values.password) {
      errors.password = 'Enter your password.';
    } else if (values.password.length > 128) {
      errors.password = 'Password cannot exceed 128 characters.';
    }

    setFieldErrors(errors);
    setFormError('');

    if (Object.keys(errors).length > 0) {
      if (errors.email) {
        emailRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }

      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);

    try {
      await login({
        email,
        password: values.password,
      });

      navigate(getReturnPath(location.state?.returnTo), {
        replace: true,
      });
    } catch (error) {
      setFieldErrors(error.errors?.fields || {});
      setFormError(
        error.message || 'We could not log you in. Please try again.',
      );
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Log in to your account"
      description="Access your personal healthcare account and pick up where you left off."
      footer={
        <p>
          New to Virtual Healthcare?{' '}
          <Link
            to="/register"
            state={{ returnTo: location.state?.returnTo }}
          >
            Create an account
          </Link>
        </p>
      }
    >
      <form
        className="auth-form"
        onSubmit={handleSubmit}
        noValidate
        aria-busy={isSubmitting}
      >
        {accountCreated && (
          <div
            className="auth-feedback auth-feedback--success"
            role="status"
          >
            Your account has been created. Log in to continue.
          </div>
        )}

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
          inputRef={emailRef}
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
          inputRef={passwordRef}
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={values.password}
          onChange={handleChange}
          error={fieldErrors.password}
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
              Logging in…
            </>
          ) : (
            <>
              Log in
              <ArrowRight size={18} aria-hidden="true" />
            </>
          )}
        </button>

        <p className="auth-form__note">
          Using a shared computer? Log out when you finish to help
          protect your account.
        </p>
      </form>
    </AuthLayout>
  );
}