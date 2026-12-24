import type { ButtonHTMLAttributes } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  iconOnly?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  iconOnly = false,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  const sizeClass = size === 'sm' ? 'voxa-btn--sm' : '';
  const iconClass = iconOnly ? 'voxa-btn--icon' : '';
  return (
    <button
      type={type}
      className={`voxa-btn voxa-btn--${variant} ${sizeClass} ${iconClass} ${className}`.trim()}
      {...rest}
    />
  );
}
