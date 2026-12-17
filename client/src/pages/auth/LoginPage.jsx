import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowRight } from 'lucide-react';

import { apiRequest } from '../../api/apiClient.js';
import AuthLayout from '../../components/auth/AuthLayout.jsx';
import AuthField from '../../components/auth/AuthField.jsx';
import { useAuth } from '../../hooks/useAuth.js';

import { loginDestination } from '../../utils/accountDestination.js';

function PasswordRecovery() {
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  async function recover(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (fields.get('password') !== fields.get('confirm')) {
      setMessage({ error: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await apiRequest('/auth/recover-password', { method: 'POST', body: {
        email: fields.get('email'), code: fields.get('code'), password: fields.get('password'),
      } });
      form.reset();
      setMessage({ success: 'Password updated. Log in with your new password.' });
    } catch (failure) {
      setMessage({ error: failure.message });
    } finally {
      setBusy(false);
    }
  }
  return <details className="mt-3">
    <summary>Forgot password?</summary>
    <p>Use a saved recovery code from your two-step verification setup.</p>
    <form onSubmit={recover} className="d-grid gap-2">
      <label>Email<input className="form-control" type="email" name="email" autoComplete="email" required /></label>
      <label>Recovery code<input className="form-control" name="code" autoComplete="off" pattern="[a-fA-F0-9]{20}" required /></label>
      <label>New password<input className="form-control" type="password" name="password" autoComplete="new-password" minLength={8} maxLength={17} required /></label>
      <label>Confirm password<input className="form-control" type="password" name="confirm" autoComplete="new-password" minLength={8} maxLength={17} required /></label>
      <button className="vh-button vh-button--outline" disabled={busy}>Reset password</button>
      {message && <p role={message.error ? 'alert' : 'status'}>{message.error || message.success}</p>}
    </form>
  </details>;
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
    code: '',
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);

  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const errorRef = useRef(null);
  const codeRef = useRef(null);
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

  useEffect(() => {
    if (needsMfa) codeRef.current?.focus();
  }, [needsMfa]);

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
    if (needsMfa && !/^(?:\d{6}|[a-fA-F0-9]{20})$/.test(values.code.trim())) {
      errors.code = 'Enter an authenticator code or a recovery code.';
    }

    setFieldErrors(errors);
    setFormError('');

    if (Object.keys(errors).length > 0) {
      if (errors.email) {
        emailRef.current?.focus();
      } else if (errors.password) {
        passwordRef.current?.focus();
      } else {
        codeRef.current?.focus();
      }

      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);

    try {
      const signedInUser = await login({
        email,
        password: values.password,
        code: needsMfa ? values.code.trim() : undefined,
      });

      navigate(loginDestination(signedInUser, location.state?.returnTo), {
        replace: true,
      });
    } catch (error) {
      if (error.code === 'MFA_REQUIRED') {
        setNeedsMfa(true);
        return;
      }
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

        {needsMfa && <AuthField inputRef={codeRef} label="Authenticator or recovery code" name="code"
          autoComplete="one-time-code" spellCheck={false} value={values.code} onChange={handleChange}
          error={fieldErrors.code} disabled={isSubmitting} maxLength={20} required />}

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
      <PasswordRecovery />
    </AuthLayout>
  );
}
