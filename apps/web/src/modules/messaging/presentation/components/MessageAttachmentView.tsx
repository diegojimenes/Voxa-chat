import { resolveServerAssetUrl } from '../../../../shared/infrastructure/http/server-url';
import { useEffect, useRef, useState } from 'react';
import { IconSparkles } from '../../../../shared/ui';
import type { MessageAttachmentDto } from '../../domain/messaging.types';

export interface MessageAttachmentViewProps {
  attachment: MessageAttachmentDto;
  onOpenLightbox?: (attachment: MessageAttachmentDto) => void;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => {
      mq.removeEventListener?.('change', onChange);
    };
  }, []);

  return reduced;
}

export function MessageAttachmentView({
  attachment,
  onOpenLightbox,
}: MessageAttachmentViewProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [manualPlaying, setManualPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const resolvedUrl = resolveServerAssetUrl(attachment.url);

  if (attachment.type === 'STICKER') {
    const label = attachment.label?.trim() || 'Figurinha';
    return (
      <div className="voxa-msg-media">
        <img
          className="voxa-msg-sticker"
          src={resolvedUrl}
          alt={`Figurinha: ${label}`}
          title={label}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (attachment.type === 'GIF') {
    const label = attachment.label?.trim() || 'GIF animado';
    const isFrozen = prefersReducedMotion && !manualPlaying;

    const handleGifLoaded = (img: HTMLImageElement) => {
      if (!isFrozen || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const width = img.naturalWidth || attachment.width || 240;
      const height = img.naturalHeight || attachment.height || 180;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext?.('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
      }
    };

    return (
      <div className="voxa-msg-media">
        <div
          className={`voxa-msg-gif ${isFrozen ? 'voxa-msg-gif--paused' : ''}`.trim()}
        >
          {isFrozen ? (
            <>
              <img
                className="voxa-msg-gif__img voxa-msg-gif__img--hidden-source"
                src={resolvedUrl}
                alt={label}
                loading="lazy"
                referrerPolicy="no-referrer"
                onLoad={(e) => handleGifLoaded(e.currentTarget)}
              />
              <canvas
                ref={canvasRef}
                className="voxa-msg-gif__canvas"
                aria-label={`${label} (pausado por movimento reduzido)`}
              />
            </>
          ) : (
            <img
              className="voxa-msg-gif__img"
              src={resolvedUrl}
              alt={label}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          )}

          {prefersReducedMotion ? (
            <button
              type="button"
              className="voxa-gif-badge voxa-gif-badge--interactive"
              onClick={() => setManualPlaying((prev) => !prev)}
              aria-pressed={manualPlaying}
              aria-label={
                manualPlaying
                  ? 'Pausar animação do GIF'
                  : 'Reproduzir animação do GIF'
              }
            >
              <IconSparkles size={10} />
              <span>{manualPlaying ? 'GIF' : 'GIF · Pausado'}</span>
            </button>
          ) : (
            <span className="voxa-gif-badge">GIF</span>
          )}
        </div>
      </div>
    );
  }

  const imageLabel = attachment.label?.trim() || 'Imagem enviada no chat';
  return (
    <div className="voxa-msg-media">
      <button
        type="button"
        className="voxa-msg-image-btn"
        onClick={() => onOpenLightbox?.(attachment)}
        aria-label={`Ampliar imagem: ${imageLabel}`}
      >
        <img
          className="voxa-msg-image"
          src={resolvedUrl}
          alt={imageLabel}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </button>
    </div>
  );
}
