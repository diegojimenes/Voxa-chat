import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Avatar } from '../../../../shared/ui';
import {
  FeedEmbedCard,
  getAllowedSpotifyEmbedUrl,
  getAllowedYouTubeEmbedUrl,
  isSafeHttpUrl,
} from './FeedEmbedCard';

describe('FeedEmbedCard & Avatar Security (Onda 25B)', () => {
  it('renderiza iframe de YouTube e Spotify com sandbox apenas quando URL bate na allowlist estrita', async () => {
    const user = userEvent.setup();
    const yt = render(
      <FeedEmbedCard
        imageUrl={null}
        caption={null}
        onOpenLightbox={vi.fn()}
        embed={{
          provider: 'youtube',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: 'Vídeo Seguro',
          description: null,
          imageUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
          siteName: 'Canal',
          videoId: 'dQw4w9WgXcQ',
          embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
        }}
      />,
    );

    const thumb = screen.getByAltText('Vídeo Seguro');
    expect(thumb).toHaveAttribute('referrerpolicy', 'no-referrer');

    await user.click(screen.getByRole('button', { name: /reproduzir vídeo/i }));
    const ytIframe = screen.getByTitle('Vídeo Seguro');
    expect(ytIframe).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-presentation allow-popups',
    );
    expect(ytIframe).toHaveAttribute(
      'referrerpolicy',
      'strict-origin-when-cross-origin',
    );
    yt.unmount();

    render(
      <FeedEmbedCard
        imageUrl={null}
        caption={null}
        onOpenLightbox={vi.fn()}
        embed={{
          provider: 'spotify',
          url: 'https://open.spotify.com/track/12345',
          title: 'Faixa Segura',
          description: null,
          imageUrl: null,
          siteName: 'Spotify',
          videoId: null,
          embedUrl: 'https://open.spotify.com/embed/track/12345',
        }}
      />,
    );

    const spIframe = screen.getByTitle('Faixa Segura');
    expect(spIframe).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-presentation allow-popups',
    );
  });

  it('bloqueia URLs maliciosas (javascript:, host fora da allowlist) sem renderizar iframe nem link perigoso', () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(
      getAllowedYouTubeEmbedUrl({
        provider: 'youtube',
        url: 'https://evil.example/watch',
        title: null,
        description: null,
        imageUrl: null,
        siteName: null,
        videoId: null,
        embedUrl: 'https://evil.example/embed/abc',
      }),
    ).toBeNull();
    expect(
      getAllowedSpotifyEmbedUrl({
        provider: 'spotify',
        url: 'https://open.spotify.com/track/1',
        title: null,
        description: null,
        imageUrl: null,
        siteName: null,
        videoId: null,
        embedUrl: 'https://evil.example/embed/1',
      }),
    ).toBeNull();

    const { container } = render(
      <FeedEmbedCard
        imageUrl={null}
        caption={null}
        onOpenLightbox={vi.fn()}
        embed={{
          provider: 'link',
          url: 'javascript:alert(1)',
          title: 'Link Malicioso',
          description: 'Bloqueado',
          imageUrl: 'javascript:alert(2)',
          siteName: 'evil',
          videoId: null,
          embedUrl: null,
        }}
      />,
    );

    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('Link Malicioso')).toBeInTheDocument();
  });

  it('Avatar renderiza imagem externa com referrerPolicy="no-referrer"', () => {
    render(
      <Avatar
        displayName="Marina"
        avatarUrl="https://cdn.example.com/marina.png"
      />,
    );
    const img = screen.getByAltText('Marina');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  });
});
