import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description: string;
  badge?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  badge,
  icon,
  action,
}: EmptyStateProps) {
  return (
    <section className="voxa-empty-state">
      {icon ? <div className="voxa-empty-state__medallion">{icon}</div> : null}
      {badge ? <span className="voxa-badge voxa-badge--accent">{badge}</span> : null}
      <h2 className="voxa-empty-state__title">{title}</h2>
      <p className="voxa-empty-state__desc">{description}</p>
      {action ?? null}
    </section>
  );
}
