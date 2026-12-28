import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MediaLightboxModal } from './MediaLightboxModal';
import { MessageAttachmentView } from './MessageAttachmentView';

describe('MediaLightboxModal & MessageAttachmentView', () => {
  it('opens image lightbox with caption and Abrir original link and closes on Escape or IconX', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <MediaLightboxModal
        attachment={{
          type: 'IMAGE',
          url: '/api/v1/media/chat/foto.png',
          mediaKey: 'chat/foto.png',
          stickerId: null,
          label: 'Foto do setup',
          width: 800,
          height: 600,
        }}
        caption="Olha o setup novo"
        onClose={onClose}
      />,
    );

    expect(
      screen.getByRole('dialog', { name: /visualizador de mídia/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Olha o setup novo')).toBeInTheDocument();

    const openLink = screen.getByRole('link', { name: /abrir original/i });
    expect(openLink).toHaveAttribute('href', 'http://localhost:3101/api/v1/media/chat/foto.png');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /fechar imagem/i }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders IMAGE, borderless STICKER and GIF respecting prefers-reduced-motion', async () => {
    const user = userEvent.setup();
    const onOpenLightbox = vi.fn();
    const originalMatchMedia = window.matchMedia;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const imageAtt = {
        type: 'IMAGE' as const,
        url: '/api/v1/media/chat/desk.png',
        mediaKey: 'chat/desk.png',
        stickerId: null,
        label: 'Mesa',
        width: 400,
        height: 300,
      };

      const { rerender } = render(
        <MessageAttachmentView
          attachment={imageAtt}
          onOpenLightbox={onOpenLightbox}
        />,
      );

      await user.click(screen.getByRole('button', { name: /ampliar imagem: mesa/i }));
      expect(onOpenLightbox).toHaveBeenCalledWith(imageAtt);

      rerender(
        <MessageAttachmentView
          attachment={{
            type: 'STICKER',
            url: '/api/v1/media/stickers/gg.webp',
            mediaKey: null,
            stickerId: '11111111-1111-4111-8111-111111111111',
            label: 'Bom trabalho',
            width: null,
            height: null,
          }}
        />,
      );
      expect(screen.getByTitle('Bom trabalho')).toHaveClass('voxa-msg-sticker');

      rerender(
        <MessageAttachmentView
          attachment={{
            type: 'GIF',
            url: '/api/v1/media/gifs/party.gif',
            mediaKey: null,
            stickerId: null,
            label: 'Festa',
            width: 300,
            height: 200,
          }}
        />,
      );

      const gifBadge = screen.getByRole('button', {
        name: /reproduzir animação do gif/i,
      });
      expect(gifBadge).toHaveTextContent('GIF · Pausado');
      await user.click(gifBadge);
      expect(
        screen.getByRole('button', { name: /pausar animação do gif/i }),
      ).toHaveTextContent('GIF');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
