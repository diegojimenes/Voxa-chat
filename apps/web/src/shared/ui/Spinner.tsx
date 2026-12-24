export interface SpinnerProps {
  label?: string;
}

export function Spinner({ label = 'Carregando...' }: SpinnerProps) {
  return (
    <div className="voxa-centered-loading" role="status" aria-live="polite">
      <div className="voxa-spinner" />
      <span>{label}</span>
    </div>
  );
}
