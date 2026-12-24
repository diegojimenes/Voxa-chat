import { useState } from 'react';
import {
  Badge,
  IconExternalLink,
  IconMusic,
  IconPlay,
} from '../../../../shared/ui';
import type { PostEmbedDto } from '../../domain/feed.types';

export interface FeedEmbedCardProps {
  imageUrl: string | null;
  embed: PostEmbedDto | null;
  caption: string | null;
  onOpenLightbox: (url: string, caption: string | null) => void;
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function FeedEmbedCard({
  imageUrl,
  embed,
  caption,
  onOpenLightbox,
}: FeedEmbedCardProps) {
  const [youtubePlaying, setYoutubePlaying] = useState(false);

  if (imageUrl) {
    return (
      <div className="voxa-post-media voxa-post-media--image">
        <button
          type="button"
          className="voxa-post-media__zoom-btn"
          onClick={() => onOpenLightbox(imageUrl, caption)}
          aria-label="Ampliar imagem do post"
        >
          <img
            src={imageUrl}
            alt={caption || 'Imagem da publicação'}
            className="voxa-post-card__img"
            loading="lazy"
          />
        </button>
      </div>
    );
  }

  if (!embed) return null;

  if (embed.provider === 'youtube') {
    const iframeSrc =
      embed.embedUrl ||
      (embed.videoId
        ? `https://www.youtube-nocookie.com/embed/${embed.videoId}?autoplay=1&rel=0`
        : null);

    return (
      <div className="voxa-embed-youtube">
        <div className="voxa-embed-youtube__stage">
          {youtubePlaying && iframeSrc ? (
            <iframe
              className="voxa-embed-youtube__iframe"
              src={iframeSrc}
              title={embed.title || 'Vídeo do YouTube'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              className="voxa-embed-youtube__facade"
              onClick={() => setYoutubePlaying(true)}
              aria-label={`Reproduzir vídeo: ${embed.title || 'YouTube'}`}
            >
              {embed.imageUrl ? (
                <img
                  src={embed.imageUrl}
                  alt={embed.title || 'Miniatura do vídeo'}
                  className="voxa-embed-youtube__thumb"
                  loading="lazy"
                />
              ) : null}
              <span className="voxa-embed-youtube__play" aria-hidden="true">
                <IconPlay size={22} />
              </span>
            </button>
          )}
        </div>

        <div className="voxa-embed-youtube__meta">
          <div className="voxa-embed-youtube__info">
            <Badge tone="danger">YouTube</Badge>
            <span className="voxa-embed-youtube__title">
              {embed.title || embed.url}
            </span>
            {embed.siteName ? (
              <span className="voxa-embed-youtube__channel">
                {embed.siteName}
              </span>
            ) : null}
          </div>
          <a
            href={embed.url}
            target="_blank"
            rel="noopener noreferrer"
            className="voxa-embed-ext-link"
            aria-label="Abrir vídeo no YouTube"
            title="Abrir no YouTube"
          >
            <IconExternalLink size={14} />
          </a>
        </div>
      </div>
    );
  }

  if (embed.provider === 'spotify') {
    const isTall =
      embed.url.includes('/playlist/') || embed.url.includes('/album/');
    const iframeSrc = embed.embedUrl || embed.url;

    return (
      <div className="voxa-embed-spotify">
        <iframe
          className="voxa-embed-spotify__iframe"
          src={iframeSrc}
          title={embed.title || 'Player do Spotify'}
          height={isTall ? 352 : 152}
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        />
        <div className="voxa-embed-spotify__footer">
          <span className="voxa-embed-spotify__meta">
            <IconMusic size={13} />
            <span>{embed.title || 'Spotify'}</span>
          </span>
          <a
            href={embed.url}
            target="_blank"
            rel="noopener noreferrer"
            className="voxa-embed-spotify__link"
          >
            <span>Abrir no Spotify</span>
            <IconExternalLink size={12} />
          </a>
        </div>
      </div>
    );
  }

  const domainLabel = embed.siteName || extractDomain(embed.url);

  return (
    <a
      href={embed.url}
      target="_blank"
      rel="noopener noreferrer"
      className="voxa-embed-og"
    >
      {embed.imageUrl ? (
        <img
          src={embed.imageUrl}
          alt={embed.title || domainLabel}
          className="voxa-embed-og__cover"
          loading="lazy"
        />
      ) : null}
      <div className="voxa-embed-og__body">
        <div className="voxa-embed-og__source">
          <Badge tone={embed.provider === 'reddit' ? 'accent' : 'neutral'}>
            {domainLabel}
          </Badge>
          <IconExternalLink size={13} className="voxa-embed-og__ext-icon" />
        </div>
        <strong className="voxa-embed-og__title">
          {embed.title || embed.url}
        </strong>
        {embed.description ? (
          <p className="voxa-embed-og__desc">{embed.description}</p>
        ) : null}
      </div>
    </a>
  );
}
