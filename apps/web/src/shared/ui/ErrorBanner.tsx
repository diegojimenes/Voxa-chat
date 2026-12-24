import { IconAlertCircle, IconX } from './icons';

export interface ErrorBannerProps {
  message: string;
  onDismiss?: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  return (
    <div className="voxa-error-banner" role="alert">
      <span className="voxa-error-banner__content">
        <IconAlertCircle size={16} className="voxa-error-banner__icon" />
        <span>{message}</span>
      </span>
      {onDismiss ? (
        <button
          type="button"
          className="voxa-btn voxa-btn--ghost voxa-btn--sm voxa-btn--icon"
          onClick={onDismiss}
          aria-label="Fechar aviso"
        >
          <IconX size={15} />
        </button>
      ) : null}
    </div>
  );
}
