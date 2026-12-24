import type { ReactNode } from 'react';

export interface BadgeProps {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'danger';
  className?: string;
}

export function Badge({ children, tone = 'neutral', className = '' }: BadgeProps) {
  const toneClass = tone === 'neutral' ? '' : `voxa-badge--${tone}`;
  return <span className={`voxa-badge ${toneClass} ${className}`.trim()}>{children}</span>;
}
