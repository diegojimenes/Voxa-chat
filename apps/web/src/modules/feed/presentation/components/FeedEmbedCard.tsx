import { resolveServerAssetUrl } from '../../../../shared/infrastructure/http/server-url';
import { useState } from 'react';
import {
  Badge,
  IconExternalLink,
  IconMusic,
  IconPlay,
} from '../../../../shared/ui';
import type { PostEmbedDto } from '../../domain/feed.types';

const IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation allow-popups';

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

export function isSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getAllowedYouTubeEmbedUrl(embed: PostEmbedDto): string | null {
  const candidate =
    embed.embedUrl ??
    (embed.videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(embed.videoId)
      ? `https://www.youtube-nocookie.com/embed/${embed.videoId}?autoplay=1&rel=0`
      : null);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'www.youtube-nocookie.com' &&
      parsed.pathname.startsWith('/embed/')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getAllowedSpotifyEmbedUrl(embed: PostEmbedDto): string | null {
  if (!embed.embedUrl) return null;
  try {
    const parsed = new URL(embed.embedUrl);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'open.spotify.com' &&
      parsed.pathname.startsWith('/embed/')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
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
    const resolvedImageUrl = resolveServerAssetUrl(imageUrl);
    return (
      <div className="voxa-post-media voxa-post-media--image">
        <button
          type="button"
          className="voxa-post-media__zoom-btn"
          onClick={() => onOpenLightbox(resolvedImageUrl, caption)}
          aria-label="Ampliar imagem do post"
        >
          <img
            src={resolvedImageUrl}
            alt={caption || 'Imagem da publicação'}
            className="voxa-post-card__img"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </button>
      </div>
    );
  }

  if (!embed) return null;

  const safeExternalUrl = isSafeHttpUrl(embed.url);
  const safeThumbUrl = isSafeHttpUrl(embed.imageUrl);

  if (embed.provider === 'youtube') {
    const iframeSrc = getAllowedYouTubeEmbedUrl(embed);

    return (
      <div className="voxa-embed-youtube">
        {iframeSrc ? (
          <div className="voxa-embed-youtube__stage">
            {youtubePlaying ? (
              <iframe
                className="voxa-embed-youtube__iframe"
                src={iframeSrc}
                title={embed.title || 'Vídeo do YouTube'}
                sandbox={IFRAME_SANDBOX}
                referrerPolicy="strict-origin-when-cross-origin"
                loading="lazy"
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
                {safeThumbUrl ? (
                  <img
                    src={safeThumbUrl}
                    alt={embed.title || 'Miniatura do vídeo'}
                    className="voxa-embed-youtube__thumb"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : null}
                <span className="voxa-embed-youtube__play" aria-hidden="true">
                  <IconPlay size={22} />
                </span>
              </button>
            )}
          </div>
        ) : null}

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
          {safeExternalUrl ? (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="voxa-embed-ext-link"
              aria-label="Abrir vídeo no YouTube"
              title="Abrir no YouTube"
            >
              <IconExternalLink size={14} />
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  if (embed.provider === 'spotify') {
    const isTall =
      embed.url.includes('/playlist/') || embed.url.includes('/album/');
    const iframeSrc = getAllowedSpotifyEmbedUrl(embed);

    return (
      <div className="voxa-embed-spotify">
        {iframeSrc ? (
          <iframe
            className="voxa-embed-spotify__iframe"
            src={iframeSrc}
            title={embed.title || 'Player do Spotify'}
            height={isTall ? 352 : 152}
            sandbox={IFRAME_SANDBOX}
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        ) : null}
        <div className="voxa-embed-spotify__footer">
          <span className="voxa-embed-spotify__meta">
            <IconMusic size={13} />
            <span>{embed.title || 'Spotify'}</span>
          </span>
          {safeExternalUrl ? (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="voxa-embed-spotify__link"
            >
              <span>Abrir no Spotify</span>
              <IconExternalLink size={12} />
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  const domainLabel = embed.siteName || extractDomain(embed.url);

  const ogContent = (
    <>
      {safeThumbUrl ? (
        <img
          src={safeThumbUrl}
          alt={embed.title || domainLabel}
          className="voxa-embed-og__cover"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : null}
      <div className="voxa-embed-og__body">
        <div className="voxa-embed-og__source">
          <Badge tone={embed.provider === 'reddit' ? 'accent' : 'neutral'}>
            {domainLabel}
          </Badge>
          {safeExternalUrl ? (
            <IconExternalLink size={13} className="voxa-embed-og__ext-icon" />
          ) : null}
        </div>
        <strong className="voxa-embed-og__title">
          {embed.title || embed.url}
        </strong>
        {embed.description ? (
          <p className="voxa-embed-og__desc">{embed.description}</p>
        ) : null}
      </div>
    </>
  );

  if (!safeExternalUrl) {
    return <div className="voxa-embed-og">{ogContent}</div>;
  }

  return (
    <a
      href={safeExternalUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="voxa-embed-og"
    >
      {ogContent}
    </a>
  );
}
