import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function AuthField({
  label,
  name,
  type = 'text',
  hint,
  error,
  disabled = false,
  inputRef,
  ...inputProps
}) {
  const generatedId = useId();
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const inputId = `auth-field-${generatedId}`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  const isPassword = type === 'password';

  const inputType =
    isPassword && isPasswordVisible ? 'text' : type;

  const describedBy = [
    hint ? hintId : null,
    error ? errorId : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  const inputClassName = [
    'auth-field__input',
    isPassword ? 'auth-field__input--password' : '',
    error ? 'is-invalid' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="auth-field">
      <label className="auth-field__label" htmlFor={inputId}>
        {label}
      </label>

      <div className="auth-field__control">
        <input
          {...inputProps}
          ref={inputRef}
          id={inputId}
          name={name}
          type={inputType}
          disabled={disabled}
          className={inputClassName}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />

        {isPassword && (
          <button
            type="button"
            className="auth-field__visibility"
            disabled={disabled}
            aria-label={
              isPasswordVisible
                ? `Hide ${label.toLowerCase()}`
                : `Show ${label.toLowerCase()}`
            }
            aria-controls={inputId}
            onClick={() => setIsPasswordVisible((visible) => !visible)}
          >
            {isPasswordVisible ? (
              <EyeOff size={20} aria-hidden="true" />
            ) : (
              <Eye size={20} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {hint && (
        <p id={hintId} className="auth-field__hint">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} className="auth-field__error">
          {error}
        </p>
      )}
    </div>
  );
}