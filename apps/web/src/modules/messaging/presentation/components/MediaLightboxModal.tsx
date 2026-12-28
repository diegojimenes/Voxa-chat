import { useEffect } from 'react';
import { sanitizeSafeMediaHref, sanitizeSafeMediaSrc } from '../../../../shared/infrastructure/http/server-url';
import { IconExternalLink, IconX } from '../../../../shared/ui';
import type { MessageAttachmentDto } from '../../domain/messaging.types';

export interface MediaLightboxModalProps {
  attachment: MessageAttachmentDto | null;
  caption?: string | null;
  onClose: () => void;
}

export function MediaLightboxModal({
  attachment,
  caption,
  onClose,
}: MediaLightboxModalProps) {
  useEffect(() => {
    if (!attachment) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [attachment, onClose]);

  if (!attachment) return null;

  const trimmedCaption = caption?.trim() || '';
  const altText = trimmedCaption || attachment.label || 'Imagem ampliada';
  const safeSrc = sanitizeSafeMediaSrc(attachment.url);
  const safeHref = sanitizeSafeMediaHref(attachment.url);

  return (
    <div
      className="voxa-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Visualizador de mídia"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="voxa-lightbox__topbar">
        {safeHref ? (
          <a
            className="voxa-lightbox__open-link"
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            <IconExternalLink size={15} />
            <span>Abrir original</span>
          </a>
        ) : null}

        <button
          type="button"
          className="voxa-lightbox__close"
          onClick={onClose}
          aria-label="Fechar imagem"
          title="Fechar imagem"
        >
          <IconX size={18} />
        </button>
      </div>

      {safeSrc ? (
        <img
          className="voxa-lightbox__img"
          src={safeSrc}
          alt={altText}
          referrerPolicy="no-referrer"
        />
      ) : null}

      {trimmedCaption.length > 0 ? (
        <p className="voxa-lightbox__caption">{trimmedCaption}</p>
      ) : null}
    </div>
  );
}
