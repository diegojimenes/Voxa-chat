import type { InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
}

export function Input({ label, error, id, className = '', ...rest }: InputProps) {
  const inputId =
    id ??
    `field-${label
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="voxa-field">
      <label className="voxa-field__label" htmlFor={inputId}>
        {label}
      </label>
      <input id={inputId} className={`voxa-input ${className}`.trim()} {...rest} />
      {error ? (
        <span className="voxa-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
