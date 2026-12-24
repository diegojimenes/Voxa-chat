import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import type { ChatMediaApi } from '../infrastructure/chat-media.api';
import type { MessagingApi } from '../infrastructure/messaging.api';
import { DirectMessagesPage } from './DirectMessagesPage';

const currentUser = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'marina',
  displayName: 'Marina',
  email: 'marina@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

describe('DirectMessagesPage (Liquid Glass)', () => {
  it('shows empty search feedback, searches users, opens a 1:1 DM conversation and sends a message via Socket.IO', async () => {
    const user = userEvent.setup();
    const convId = 'dddd1111-1111-4111-8111-111111111111';
    const lucas = {
      id: '22222222-2222-4222-8222-222222222222',
      username: 'lucas_voz',
      displayName: 'Lucas Voz',
      avatarUrl: null,
      online: true,
    };

    const searchUsersMock = vi
      .fn()
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [lucas] });

    const fakeAuthApi = {
      searchUsers: searchUsersMock,
    } as unknown as AuthApi;

    const fakeMessagingApi = {
      listDirectConversations: vi.fn().mockResolvedValue({ items: [] }),
      openDirectConversation: vi.fn().mockResolvedValue({
        conversation: {
          id: convId,
          peer: lucas,
          lastMessage: null,
          lastMessageAt: '2026-12-23T12:00:00.000Z',
          createdAt: '2026-12-23T12:00:00.000Z',
        },
      }),
      listDirectMessages: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    } as unknown as MessagingApi;

    const fakeSocket = {
      isConnected: () => true,
      on: vi.fn(() => () => {}),
      emitWithAck: vi.fn().mockResolvedValue({
        ok: true,
        data: {
          message: {
            id: 'mmmm2222-2222-4222-8222-222222222222',
            conversationId: convId,
            sender: {
              id: currentUser.id,
              username: currentUser.username,
              displayName: currentUser.displayName,
              avatarUrl: null,
              online: true,
            },
            content: 'Bora pra call?',
            createdAt: '2026-12-23T12:02:00.000Z',
          },
        },
      }),
    } as unknown as SocketClient;

    render(
      <MemoryRouter initialEntries={['/dms']}>
        <AuthProvider api={fakeAuthApi} initialUser={currentUser} initialToken="jwt">
          <DirectMessagesPage api={fakeMessagingApi} socket={fakeSocket} />
        </AuthProvider>
      </MemoryRouter>,
    );

    const searchInput = screen.getByLabelText(/buscar usuário/i);
    await user.type(searchInput, 'zzz');
    await waitFor(() => {
      expect(
        screen.getByText(/nenhuma pessoa encontrada para "zzz"/i),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /limpar busca/i }));
    await user.type(searchInput, 'luc');

    await waitFor(() => {
      expect(screen.getByText('Lucas Voz')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /lucas voz/i }));
    await waitFor(() => {
      expect(
        screen.getByLabelText(/enviar mensagem para lucas voz/i),
      ).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/enviar mensagem para lucas voz/i),
      'Bora pra call?',
    );
    await user.click(screen.getByRole('button', { name: /^enviar$/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Bora pra call?').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('renders attachment previewText in sidebar and sends a sticker in DM with empty content', async () => {
    const user = userEvent.setup();
    const convId = 'dddd2222-2222-4222-8222-222222222222';
    const stickerId = '66666666-6666-4666-8666-666666666666';
    const ana = {
      id: '33333333-3333-4333-8333-333333333333',
      username: 'ana_design',
      displayName: 'Ana Design',
      avatarUrl: null,
      online: true,
    };

    const sendDirectMessage = vi.fn().mockResolvedValue({
      message: {
        id: 'dm-sticker-1',
        conversationId: convId,
        sender: {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName,
          avatarUrl: null,
          online: true,
        },
        content: '',
        attachment: {
          type: 'STICKER',
          url: '/api/v1/media/stickers/joinha.webp',
          mediaKey: null,
          stickerId,
          label: 'Joinha',
          width: null,
          height: null,
        },
        createdAt: '2026-12-23T12:10:00.000Z',
      },
    });

    const fakeMessagingApi = {
      listDirectConversations: vi.fn().mockResolvedValue({
        items: [
          {
            id: convId,
            peer: ana,
            lastMessage: {
              id: 'dm-prev-1',
              senderId: ana.id,
              content: '',
              attachmentType: 'IMAGE',
              previewText: 'Imagem',
              createdAt: '2026-12-23T12:05:00.000Z',
            },
            lastMessageAt: '2026-12-23T12:05:00.000Z',
            createdAt: '2026-12-23T12:00:00.000Z',
          },
        ],
      }),
      listDirectMessages: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'dm-prev-1',
            conversationId: convId,
            sender: ana,
            content: '',
            attachment: {
              type: 'IMAGE',
              url: '/api/v1/media/chat/wireframe.png',
              mediaKey: 'chat/wireframe.png',
              stickerId: null,
              label: 'Wireframe',
              width: 800,
              height: 500,
            },
            createdAt: '2026-12-23T12:05:00.000Z',
          },
        ],
        nextCursor: null,
      }),
      sendDirectMessage,
    } as unknown as MessagingApi;

    const fakeMediaApi = {
      listStickers: vi.fn().mockResolvedValue({
        packs: [
          {
            slug: 'voxa-oficial',
            name: 'Pacote oficial Voxa',
            isOfficial: true,
            stickers: [
              {
                id: stickerId,
                packSlug: 'voxa-oficial',
                packName: 'Pacote oficial Voxa',
                label: 'Joinha',
                url: '/api/v1/media/stickers/joinha.webp',
                mediaKey: null,
                ownerId: null,
                isOfficial: true,
                createdAt: '2026-12-23T12:00:00.000Z',
              },
            ],
          },
        ],
        items: [],
      }),
      searchGifs: vi.fn().mockResolvedValue({ provider: 'local', query: '', items: [] }),
    } as unknown as ChatMediaApi;

    const fakeSocket = {
      isConnected: () => false,
      on: vi.fn(() => () => {}),
      emitWithAck: vi.fn(),
    } as unknown as SocketClient;

    render(
      <MemoryRouter initialEntries={[`/dms/${convId}`]}>
        <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
          <DirectMessagesPage
            api={fakeMessagingApi}
            mediaApi={fakeMediaApi}
            socket={fakeSocket}
          />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Imagem')).toBeInTheDocument();
      expect(screen.getByAltText('Wireframe')).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /abrir figurinhas e gifs/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /enviar figurinha joinha/i }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /enviar figurinha joinha/i }),
    );

    await waitFor(() => {
      expect(sendDirectMessage).toHaveBeenCalledWith(convId, '', {
        type: 'STICKER',
        stickerId,
      });
      expect(screen.getByText('Figurinha')).toBeInTheDocument();
    });
  });
});
