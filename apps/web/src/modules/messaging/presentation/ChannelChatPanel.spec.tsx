import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MESSAGING_WS_EVENTS,
  type WsChannelMessageNotifyEvent,
} from '@voxa/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import type { ChatMediaApi } from '../infrastructure/chat-media.api';
import type { MessagingApi } from '../infrastructure/messaging.api';
import { ChannelChatPanel } from './ChannelChatPanel';

const CURRENT_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'diego_dev',
  displayName: 'Diego Dev',
  email: 'diego@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

const AUTHOR_LUCAS = {
  id: '22222222-2222-4222-8222-222222222222',
  username: 'lucas',
  displayName: 'Lucas',
  avatarUrl: null,
  online: true,
};

describe('ChannelChatPanel realtime subscription, grouping & header controls', () => {
  it('emits channel:subscribe when socket connects AFTER mount and appends deduplicated channel:message:notify', async () => {
    const channelId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const groupId = 'gggggggg-gggg-4ggg-8ggg-gggggggggggg';
    const listeners = new Map<string, Set<(payload: unknown) => void>>();
    let connected = false;

    const emitWithAck = vi.fn().mockResolvedValue({ ok: true, data: { channelId } });
    const fakeSocket = {
      isConnected: () => connected,
      on: vi.fn((event: string, fn: (payload: unknown) => void) => {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(fn);
        return () => {
          set?.delete(fn);
        };
      }),
      off: vi.fn((event: string, fn: (payload: unknown) => void) => {
        listeners.get(event)?.delete(fn);
      }),
      emitWithAck,
    } as unknown as SocketClient;

    const fakeApi = {
      listChannelMessages: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    } as unknown as MessagingApi;

    render(
      <AuthProvider api={{} as AuthApi} initialUser={CURRENT_USER} initialToken="jwt">
        <ChannelChatPanel
          groupId={groupId}
          channelId={channelId}
          channelName="geral"
          api={fakeApi}
          socket={fakeSocket}
        />
      </AuthProvider>,
    );

    expect(emitWithAck).not.toHaveBeenCalledWith(
      MESSAGING_WS_EVENTS.CHANNEL_SUBSCRIBE,
      expect.anything(),
    );

    connected = true;
    act(() => {
      for (const fn of listeners.get('connect') ?? []) {
        fn(undefined);
      }
    });

    expect(emitWithAck).toHaveBeenCalledWith(MESSAGING_WS_EVENTS.CHANNEL_SUBSCRIBE, {
      channelId,
    });

    const notifyEvent: WsChannelMessageNotifyEvent = {
      groupId,
      channelId,
      channelName: 'geral',
      previewText: 'Chegou em tempo real!',
      message: {
        id: 'm9999999-9999-4999-8999-999999999999',
        channelId,
        author: AUTHOR_LUCAS,
        content: 'Chegou em tempo real!',
        attachment: null,
        createdAt: '2026-12-23T12:15:00.000Z',
      },
    };

    act(() => {
      for (const fn of listeners.get(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION) ?? []) {
        fn(notifyEvent);
      }
      for (const fn of listeners.get(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NEW) ?? []) {
        fn({ message: notifyEvent.message });
      }
    });

    await waitFor(() => {
      expect(screen.getAllByText('Chegou em tempo real!')).toHaveLength(1);
    });
  });

  it('groups consecutive messages from the same author within 5 minutes and exposes header toggle controls', async () => {
    const user = userEvent.setup();
    const channelId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const onToggleMembers = vi.fn();
    const onOpenSidebar = vi.fn();

    const fakeSocket = {
      isConnected: () => false,
      on: vi.fn(() => () => {}),
      emitWithAck: vi.fn(),
    } as unknown as SocketClient;

    const fakeApi = {
      listChannelMessages: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'm1',
            channelId,
            author: AUTHOR_LUCAS,
            content: 'Primeira mensagem',
            createdAt: '2026-12-23T14:00:00.000Z',
          },
          {
            id: 'm2',
            channelId,
            author: AUTHOR_LUCAS,
            content: 'Segunda mensagem em 2 min',
            createdAt: '2026-12-23T14:02:00.000Z',
          },
          {
            id: 'm3',
            channelId,
            author: AUTHOR_LUCAS,
            content: 'Terceira mensagem apos 10 min',
            createdAt: '2026-12-23T14:12:00.000Z',
          },
        ],
        nextCursor: null,
      }),
    } as unknown as MessagingApi;

    const { container } = render(
      <AuthProvider api={{} as AuthApi} initialUser={CURRENT_USER} initialToken="jwt">
        <ChannelChatPanel
          channelId={channelId}
          channelName="geral"
          membersCount={4}
          membersOpen={false}
          onToggleMembers={onToggleMembers}
          onOpenSidebar={onOpenSidebar}
          api={fakeApi}
          socket={fakeSocket}
        />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Primeira mensagem')).toBeInTheDocument();
    });

    // Author header rendered twice (m1 and m3), omitted on m2 (grouped)
    expect(screen.getAllByText('Lucas')).toHaveLength(2);
    const articles = container.querySelectorAll('article.voxa-chat-msg');
    expect(articles[0]).toHaveClass('voxa-chat-msg--group-start');
    expect(articles[1]).toHaveClass('voxa-chat-msg--grouped');
    expect(articles[2]).toHaveClass('voxa-chat-msg--group-start');

    await user.click(screen.getByRole('button', { name: /membros \(4\)/i }));
    expect(onToggleMembers).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /abrir lista de espaços/i }));
    expect(onOpenSidebar).toHaveBeenCalledTimes(1);
  });

  it('sends a sticker with empty content via Socket.IO and opens MediaLightboxModal on image click', async () => {
    const user = userEvent.setup();
    const channelId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const stickerId = '55555555-5555-4555-8555-555555555555';

    const emitWithAck = vi.fn().mockImplementation(async (event: string) => {
      if (event === MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_SEND) {
        return {
          ok: true,
          data: {
            message: {
              id: 'm-sticker-1',
              channelId,
              author: {
                id: CURRENT_USER.id,
                username: CURRENT_USER.username,
                displayName: CURRENT_USER.displayName,
                avatarUrl: null,
                online: true,
              },
              content: '',
              attachment: {
                type: 'STICKER',
                url: '/api/v1/media/stickers/coffee.webp',
                mediaKey: null,
                stickerId,
                label: 'Café Voxa',
                width: null,
                height: null,
              },
              createdAt: '2026-12-23T14:20:00.000Z',
            },
          },
        };
      }
      return { ok: true, data: { channelId } };
    });

    const fakeSocket = {
      isConnected: () => true,
      on: vi.fn(() => () => {}),
      off: vi.fn(),
      emitWithAck,
    } as unknown as SocketClient;

    const fakeApi = {
      listChannelMessages: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'm-img-1',
            channelId,
            author: AUTHOR_LUCAS,
            content: 'Foto da lousa',
            attachment: {
              type: 'IMAGE',
              url: '/api/v1/media/chat/lousa.png',
              mediaKey: 'chat/lousa.png',
              stickerId: null,
              label: 'Lousa',
              width: 600,
              height: 400,
            },
            createdAt: '2026-12-23T14:15:00.000Z',
          },
        ],
        nextCursor: null,
      }),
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
                label: 'Café Voxa',
                url: '/api/v1/media/stickers/coffee.webp',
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

    render(
      <AuthProvider api={{} as AuthApi} initialUser={CURRENT_USER} initialToken="jwt">
        <ChannelChatPanel
          channelId={channelId}
          channelName="geral"
          api={fakeApi}
          mediaApi={fakeMediaApi}
          socket={fakeSocket}
        />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Foto da lousa')).toBeInTheDocument();
    });

    // Click message image to open lightbox
    await user.click(screen.getByRole('button', { name: /ampliar imagem: lousa/i }));
    expect(
      screen.getByRole('dialog', { name: /visualizador de mídia/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /fechar imagem/i }));

    // Open sticker picker and send sticker in 1 click (content === '')
    await user.click(
      screen.getByRole('button', { name: /abrir figurinhas e gifs/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /enviar figurinha café voxa/i }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole('button', { name: /enviar figurinha café voxa/i }),
    );

    await waitFor(() => {
      expect(emitWithAck).toHaveBeenCalledWith(
        MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_SEND,
        expect.objectContaining({
          channelId,
          content: '',
          attachment: {
            type: 'STICKER',
            stickerId,
          },
        }),
      );
      expect(screen.getByTitle('Café Voxa')).toBeInTheDocument();
    });
  });
});
