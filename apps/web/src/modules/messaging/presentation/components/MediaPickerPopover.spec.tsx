import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMediaApi } from '../../infrastructure/chat-media.api';
import { MediaPickerPopover } from './MediaPickerPopover';

const OFFICIAL_STICKER = {
  id: '11111111-1111-4111-8111-111111111111',
  packSlug: 'voxa-oficial',
  packName: 'Pacote oficial Voxa',
  label: 'Cafézinho',
  url: '/api/v1/media/stickers/oficial-cafe.webp',
  mediaKey: null,
  ownerId: null,
  isOfficial: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

const CUSTOM_STICKER = {
  id: '22222222-2222-4222-8222-222222222222',
  packSlug: 'meus-adesivos',
  packName: 'Minhas figurinhas',
  label: 'Deploy OK',
  url: '/api/v1/media/stickers/custom-deploy.png',
  mediaKey: 'stickers/custom-deploy.png',
  ownerId: '99999999-9999-4999-8999-999999999999',
  isOfficial: false,
  createdAt: '2026-12-23T12:01:00.000Z',
};

const CREATED_STICKER = {
  id: '33333333-3333-4333-8333-333333333333',
  packSlug: 'meus-adesivos',
  packName: 'Minhas figurinhas',
  label: 'Foguete',
  url: '/api/v1/media/stickers/foguete.png',
  mediaKey: 'stickers/foguete.png',
  ownerId: '99999999-9999-4999-8999-999999999999',
  isOfficial: false,
  createdAt: '2026-12-23T12:05:00.000Z',
};

describe('MediaPickerPopover (Figurinhas e GIFs)', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:sticker-preview');
    URL.revokeObjectURL = vi.fn();
  });

  it('sends sticker in 1 click, shows delete only for custom stickers, creates new custom sticker and deletes own sticker', async () => {
    const user = userEvent.setup();
    const onSelectSticker = vi.fn();
    const onClose = vi.fn();

    const fakeMediaApi = {
      listStickers: vi.fn().mockResolvedValue({
        packs: [
          {
            slug: 'meus-adesivos',
            name: 'Minhas figurinhas',
            isOfficial: false,
            stickers: [CUSTOM_STICKER],
          },
          {
            slug: 'voxa-oficial',
            name: 'Pacote oficial Voxa',
            isOfficial: true,
            stickers: [OFFICIAL_STICKER],
          },
        ],
        items: [CUSTOM_STICKER, OFFICIAL_STICKER],
      }),
      uploadChatMedia: vi.fn().mockResolvedValue({
        mediaKey: 'stickers/foguete.png',
        url: '/api/v1/media/stickers/foguete.png',
        mimeType: 'image/png',
        sizeBytes: 1200,
      }),
      createSticker: vi.fn().mockResolvedValue({ sticker: CREATED_STICKER }),
      deleteSticker: vi.fn().mockResolvedValue(undefined),
      searchGifs: vi.fn().mockResolvedValue({ provider: 'local', query: '', items: [] }),
    } as unknown as ChatMediaApi;

    render(
      <MediaPickerPopover
        open={true}
        onClose={onClose}
        onSelectSticker={onSelectSticker}
        onSelectGif={vi.fn()}
        onUploadGifFile={vi.fn()}
        api={fakeMediaApi}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Enviar figurinha Cafézinho')).toBeInTheDocument();
    });

    // Official sticker must NOT have a delete button
    expect(
      screen.queryByLabelText('Excluir figurinha Cafézinho'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByLabelText('Excluir figurinha Deploy OK'),
    ).toBeInTheDocument();

    // 1-click send official sticker
    await user.click(screen.getByLabelText('Enviar figurinha Cafézinho'));
    expect(onSelectSticker).toHaveBeenCalledWith(OFFICIAL_STICKER);

    // Inline create sticker (>1MB rejected, <=1MB accepted)
    await user.click(screen.getByRole('button', { name: /nova figurinha/i }));
    const stickerInput = screen.getByLabelText(
      /arquivo da nova figurinha/i,
    ) as HTMLInputElement;

    const tooBig = new File([new Uint8Array([1, 2])], 'gigante.png', {
      type: 'image/png',
    });
    Object.defineProperty(tooBig, 'size', { value: 2 * 1024 * 1024 });
    fireEvent.change(stickerInput, { target: { files: [tooBig] } });
    expect(screen.getByText(/a figurinha deve ter no máximo 1 mb/i)).toBeInTheDocument();

    const validPng = new File([new Uint8Array([137, 80, 78, 71])], 'foguete.png', {
      type: 'image/png',
    });
    fireEvent.change(stickerInput, { target: { files: [validPng] } });
    await user.type(screen.getByLabelText(/nome da figurinha/i), 'Foguete');
    await user.click(screen.getByRole('button', { name: /salvar figurinha/i }));

    await waitFor(() => {
      expect(fakeMediaApi.uploadChatMedia).toHaveBeenCalledWith(validPng, 'sticker');
      expect(fakeMediaApi.createSticker).toHaveBeenCalledWith({
        mediaKey: 'stickers/foguete.png',
        label: 'Foguete',
      });
      expect(screen.getByLabelText('Enviar figurinha Foguete')).toBeInTheDocument();
    });

    // Delete custom sticker with inline confirmation
    await user.click(screen.getByLabelText('Excluir figurinha Deploy OK'));
    await user.click(screen.getByRole('button', { name: /confirmar exclusão/i }));

    await waitFor(() => {
      expect(fakeMediaApi.deleteSticker).toHaveBeenCalledWith(CUSTOM_STICKER.id);
      expect(
        screen.queryByLabelText('Enviar figurinha Deploy OK'),
      ).not.toBeInTheDocument();
    });

    // Escape closes
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('searches and sends GIFs on the GIFs tab and supports uploading a local .gif file', async () => {
    const user = userEvent.setup();
    const onSelectGif = vi.fn();
    const onUploadGifFile = vi.fn();
    const onClose = vi.fn();

    const gifTrending = {
      id: 'gif-1',
      title: 'Gato digitando',
      url: '/api/v1/media/gifs/gato.gif',
      previewUrl: '/api/v1/media/gifs/gato.gif',
      width: 320,
      height: 240,
      provider: 'local' as const,
    };

    const gifFiltered = {
      id: 'gif-2',
      title: 'Aplausos',
      url: '/api/v1/media/gifs/aplausos.gif',
      previewUrl: '/api/v1/media/gifs/aplausos.gif',
      width: 320,
      height: 240,
      provider: 'local' as const,
    };

    const searchGifs = vi
      .fn()
      .mockResolvedValueOnce({ provider: 'local', query: '', items: [gifTrending] })
      .mockResolvedValueOnce({
        provider: 'local',
        query: 'aplausos',
        items: [gifFiltered],
      });

    const fakeMediaApi = {
      listStickers: vi.fn().mockResolvedValue({ packs: [], items: [] }),
      searchGifs,
    } as unknown as ChatMediaApi;

    render(
      <MediaPickerPopover
        open={true}
        onClose={onClose}
        onSelectSticker={vi.fn()}
        onSelectGif={onSelectGif}
        onUploadGifFile={onUploadGifFile}
        api={fakeMediaApi}
      />,
    );

    await user.click(screen.getByRole('tab', { name: /gifs/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('Enviar GIF Gato digitando')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/buscar gifs/i), 'aplausos');
    await waitFor(() => {
      expect(searchGifs).toHaveBeenCalledWith('aplausos', 20, expect.any(AbortSignal));
      expect(screen.getByLabelText('Enviar GIF Aplausos')).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText('Enviar GIF Aplausos'));
    expect(onSelectGif).toHaveBeenCalledWith(gifFiltered);

    // Local .gif trigger
    const gifFileInput = screen.getByLabelText(
      /selecionar arquivo gif do computador/i,
    ) as HTMLInputElement;
    const localGif = new File([new Uint8Array([71, 73, 70])], 'local.gif', {
      type: 'image/gif',
    });
    fireEvent.change(gifFileInput, { target: { files: [localGif] } });
    expect(onUploadGifFile).toHaveBeenCalledWith(localGif);
  });
});
