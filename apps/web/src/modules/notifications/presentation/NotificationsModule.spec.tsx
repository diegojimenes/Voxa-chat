import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MESSAGING_WS_EVENTS,
  type WsChannelMessageNotifyEvent,
  type WsDirectMessageNewEvent,
} from '@voxa/contracts';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../../app/layout/AppShell';
import {
  VoiceBridgeContext,
  type VoiceBridgeValue,
} from '../../../shared/domain/voice-bridge';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import { NotificationsProvider } from '../application/notifications.context';
import { GroupsPage } from '../../groups/presentation/GroupsPage';
import type { GroupsApi } from '../../groups/infrastructure/groups.api';
import type { ChannelsApi } from '../../channels/infrastructure/channels.api';
import type { MessagingApi } from '../../messaging/infrastructure/messaging.api';
import { DirectMessagesPage } from '../../messaging/presentation/DirectMessagesPage';

const CURRENT_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'diego_dev',
  displayName: 'Diego Dev',
  email: 'diego@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

const OTHER_USER = {
  id: '22222222-2222-4222-8222-222222222222',
  username: 'marina',
  displayName: 'Marina Silva',
  avatarUrl: null,
  online: true,
};

function createFakeSocket() {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const socket = {
    isConnected: () => true,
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
    emitWithAck: vi.fn().mockResolvedValue({ ok: true, data: undefined }),
  } as unknown as SocketClient;

  const emitServer = (event: string, payload: unknown) => {
    const handlers = listeners.get(event);
    if (!handlers) return;
    for (const fn of handlers) {
      fn(payload);
    }
  };

  return { socket, emitServer };
}

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="current-location">{loc.pathname + loc.search}</div>;
}

describe('NotificationsProvider, TopNav badges, sound toggle & Toast navigation', () => {
  afterEach(() => {
    document.title = 'Zunir';
    vi.restoreAllMocks();
  });

  it('tracks unread badges, updates document.title, plays/mutes sound, navigates on toast click and ignores own messages', async () => {
    const user = userEvent.setup();
    const { socket, emitServer } = createFakeSocket();
    const soundPlayer = vi.fn();

    const groupId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const channelId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const convId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

    const voiceValue: VoiceBridgeValue = {
      enabled: true,
      activeChannelId: null,
      activeChannelName: null,
      roomState: null,
      occupancyByChannel: {},
      joiningChannelId: null,
      muted: false,
      deafened: false,
      screenSharing: false,
      stageExpanded: false,
      error: null,
      joinChannel: vi.fn(),
      leaveChannel: vi.fn(),
      toggleMute: vi.fn(),
      toggleDeafen: vi.fn(),
      startScreenShare: vi.fn(),
      stopScreenShare: vi.fn(),
      toggleStageExpanded: vi.fn(),
      setStageExpanded: vi.fn(),
      clearError: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={['/feed']}>
        <AuthProvider api={{} as AuthApi} initialUser={CURRENT_USER} initialToken="jwt">
          <VoiceBridgeContext.Provider value={voiceValue}>
            <NotificationsProvider socket={socket} soundPlayer={soundPlayer}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route path="/feed" element={<LocationProbe />} />
                  <Route path="/groups/:groupId" element={<LocationProbe />} />
                  <Route path="/dms/:conversationId" element={<LocationProbe />} />
                </Route>
              </Routes>
            </NotificationsProvider>
          </VoiceBridgeContext.Provider>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(document.title).toBe('Zunir');

    // 1. Incoming channel notification from Marina
    const chEvent: WsChannelMessageNotifyEvent = {
      groupId,
      channelId,
      channelName: 'geral',
      previewText: 'Pessoal, deploy subiu!',
      message: {
        id: 'm1111111-1111-4111-8111-111111111111',
        channelId,
        author: OTHER_USER,
        content: 'Pessoal, deploy subiu!',
        attachment: null,
        createdAt: '2026-12-23T12:10:00.000Z',
      },
    };
    act(() => {
      emitServer(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, chEvent);
    });

    expect(document.title).toBe('(1) Zunir');
    expect(soundPlayer).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/1 não lidas em espaços/i)).toBeInTheDocument();
    expect(screen.getByText('Pessoal, deploy subiu!')).toBeInTheDocument();
    expect(screen.getByText('#geral')).toBeInTheDocument();

    // 2. Own message must be ignored
    act(() => {
      emitServer(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, {
        ...chEvent,
        message: {
          ...chEvent.message,
          id: 'm2222222-2222-4222-8222-222222222222',
          author: {
            id: CURRENT_USER.id,
            username: CURRENT_USER.username,
            displayName: CURRENT_USER.displayName,
            avatarUrl: null,
            online: true,
          },
          content: 'Minha propria mensagem',
        },
      });
    });
    expect(document.title).toBe('(1) Zunir');
    expect(soundPlayer).toHaveBeenCalledTimes(1);

    // 3. Toggle sound OFF in TopNav -> next DM should NOT play sound
    await user.click(
      screen.getByRole('button', { name: /silenciar som de notificações/i }),
    );
    expect(
      screen.getByRole('button', { name: /ativar som de notificações/i }),
    ).toBeInTheDocument();

    const dmEvent: WsDirectMessageNewEvent = {
      message: {
        id: 'm3333333-3333-4333-8333-333333333333',
        conversationId: convId,
        sender: OTHER_USER,
        content: 'Oi no privado!',
        attachment: null,
        createdAt: '2026-12-23T12:11:00.000Z',
      },
    };
    act(() => {
      emitServer(MESSAGING_WS_EVENTS.DM_MESSAGE_NEW, dmEvent);
    });

    expect(document.title).toBe('(2) Zunir');
    expect(soundPlayer).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/1 não lidas em mensagens/i)).toBeInTheDocument();

    // 4. Click channel toast -> navigates to /groups/:groupId?channelId=:channelId & clears channel unread
    await user.click(screen.getByText('Pessoal, deploy subiu!'));
    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe(
        `/groups/${groupId}?channelId=${channelId}`,
      );
    });
    expect(document.title).toBe('(1) Zunir');
    expect(screen.queryByLabelText(/não lidas em espaços/i)).not.toBeInTheDocument();

    // 5. Click DM toast -> navigates to /dms/:conversationId & resets document.title to Voxa
    await user.click(screen.getByText('Oi no privado!'));
    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe(`/dms/${convId}`);
    });
    expect(document.title).toBe('Zunir');
  });

  it('renders unread badges in GroupsPage and DirectMessagesPage, supports ?channelId=, and suppresses sound when deafened', async () => {
    const user = userEvent.setup();
    const { socket, emitServer } = createFakeSocket();
    const soundPlayer = vi.fn();

    const groupId = 'gggg1111-1111-4111-8111-111111111111';
    const chGeral = 'cccc1111-1111-4111-8111-111111111111';
    const chRandom = 'cccc2222-2222-4222-8222-222222222222';
    const convA = 'dddd1111-1111-4111-8111-111111111111';
    const convB = 'dddd2222-2222-4222-8222-222222222222';

    const fakeGroupsApi = {
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: groupId,
            name: 'Dev Squad',
            description: null,
            inviteCode: 'DEV12345',
            ownerId: CURRENT_USER.id,
            myRole: 'OWNER',
            memberCount: 2,
            createdAt: '2026-12-23T12:00:00.000Z',
          },
        ],
      }),
      details: vi.fn().mockResolvedValue({
        group: {
          id: groupId,
          name: 'Dev Squad',
          description: null,
          inviteCode: 'DEV12345',
          ownerId: CURRENT_USER.id,
          myRole: 'OWNER',
          memberCount: 2,
          createdAt: '2026-12-23T12:00:00.000Z',
          channels: [
            {
              id: chGeral,
              groupId,
              name: 'geral',
              type: 'TEXT',
              maxParticipants: null,
              activeVoiceCount: 0,
              createdAt: '2026-12-23T12:00:00.000Z',
            },
            {
              id: chRandom,
              groupId,
              name: 'random',
              type: 'TEXT',
              maxParticipants: null,
              activeVoiceCount: 0,
              createdAt: '2026-12-23T12:00:00.000Z',
            },
          ],
        },
      }),
      members: vi.fn().mockResolvedValue({ items: [] }),
    } as unknown as GroupsApi;

    const fakeMessagingApi = {
      listChannelMessages: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
      listDirectConversations: vi.fn().mockResolvedValue({
        items: [
          {
            id: convA,
            peer: OTHER_USER,
            lastMessage: null,
            lastMessageAt: '2026-12-23T12:05:00.000Z',
            createdAt: '2026-12-23T12:00:00.000Z',
          },
          {
            id: convB,
            peer: {
              id: '33333333-3333-4333-8333-333333333333',
              username: 'lucas',
              displayName: 'Lucas Voz',
              avatarUrl: null,
              online: true,
            },
            lastMessage: null,
            lastMessageAt: '2026-12-23T12:01:00.000Z',
            createdAt: '2026-12-23T12:00:00.000Z',
          },
        ],
      }),
      listDirectMessages: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    } as unknown as MessagingApi;

    const deafenedVoice: VoiceBridgeValue = {
      enabled: true,
      activeChannelId: null,
      activeChannelName: null,
      roomState: null,
      occupancyByChannel: {},
      joiningChannelId: null,
      muted: true,
      deafened: true,
      screenSharing: false,
      stageExpanded: false,
      error: null,
      joinChannel: vi.fn(),
      leaveChannel: vi.fn(),
      toggleMute: vi.fn(),
      toggleDeafen: vi.fn(),
      startScreenShare: vi.fn(),
      stopScreenShare: vi.fn(),
      toggleStageExpanded: vi.fn(),
      setStageExpanded: vi.fn(),
      clearError: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={[`/groups/${groupId}?channelId=${chRandom}`]}>
        <AuthProvider api={{} as AuthApi} initialUser={CURRENT_USER} initialToken="jwt">
          <VoiceBridgeContext.Provider value={deafenedVoice}>
            <NotificationsProvider socket={socket} soundPlayer={soundPlayer}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route
                    path="/groups/:groupId"
                    element={
                      <GroupsPage
                        api={fakeGroupsApi}
                        channelsClient={{} as ChannelsApi}
                        messagingClient={fakeMessagingApi}
                        socket={socket}
                      />
                    }
                  />
                  <Route
                    path="/dms"
                    element={
                      <DirectMessagesPage api={fakeMessagingApi} socket={socket} />
                    }
                  />
                  <Route
                    path="/dms/:conversationId"
                    element={
                      <DirectMessagesPage api={fakeMessagingApi} socket={socket} />
                    }
                  />
                </Route>
              </Routes>
            </NotificationsProvider>
          </VoiceBridgeContext.Provider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '#random' })).toBeInTheDocument();
    });

    act(() => {
      emitServer(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, {
        groupId,
        channelId: chGeral,
        channelName: 'geral',
        message: {
          id: 'm4444444-4444-4444-8444-444444444444',
          channelId: chGeral,
          author: OTHER_USER,
          content: 'Novidade no geral',
          createdAt: '2026-12-23T12:12:00.000Z',
        },
      });
    });

    expect(soundPlayer).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/1 mensagens n[aã]o lidas em dev squad/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/1 n[aã]o lidas em #geral/i)).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /mensagens/i }));
    await waitFor(() => {
      expect(screen.getByText('Lucas Voz')).toBeInTheDocument();
    });

    act(() => {
      emitServer(MESSAGING_WS_EVENTS.DM_MESSAGE_NEW, {
        message: {
          id: 'm5555555-5555-4555-8555-555555555555',
          conversationId: convB,
          sender: {
            id: '33333333-3333-4333-8333-333333333333',
            username: 'lucas',
            displayName: 'Lucas Voz',
            avatarUrl: null,
            online: true,
          },
          content: 'Fala Diego!',
          createdAt: '2026-12-23T12:13:00.000Z',
        },
      });
    });

    expect(screen.getByLabelText(/1 n[aã]o lidas de lucas voz/i)).toBeInTheDocument();
  });

  it('displays attachment preview labels (Figurinha and GIF) in toasts when caption is empty', async () => {
    const { socket, emitServer } = createFakeSocket();
    const groupId = 'gggg1111-1111-4111-8111-111111111111';
    const chGeral = 'cccc1111-1111-4111-8111-111111111111';
    const convA = 'dddd1111-1111-4111-8111-111111111111';

    const voiceValue: VoiceBridgeValue = {
      enabled: true,
      activeChannelId: null,
      activeChannelName: null,
      roomState: null,
      occupancyByChannel: {},
      joiningChannelId: null,
      muted: false,
      deafened: false,
      screenSharing: false,
      stageExpanded: false,
      error: null,
      joinChannel: vi.fn(),
      leaveChannel: vi.fn(),
      toggleMute: vi.fn(),
      toggleDeafen: vi.fn(),
      startScreenShare: vi.fn(),
      stopScreenShare: vi.fn(),
      toggleStageExpanded: vi.fn(),
      setStageExpanded: vi.fn(),
      clearError: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={['/feed']}>
        <AuthProvider api={{} as AuthApi} initialUser={CURRENT_USER} initialToken="jwt">
          <VoiceBridgeContext.Provider value={voiceValue}>
            <NotificationsProvider socket={socket} soundPlayer={vi.fn()}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route path="/feed" element={<LocationProbe />} />
                </Route>
              </Routes>
            </NotificationsProvider>
          </VoiceBridgeContext.Provider>
        </AuthProvider>
      </MemoryRouter>,
    );

    act(() => {
      emitServer(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, {
        groupId,
        channelId: chGeral,
        channelName: 'geral',
        previewText: 'Figurinha',
        message: {
          id: 'm-toast-sticker',
          channelId: chGeral,
          author: OTHER_USER,
          content: '',
          attachment: {
            type: 'STICKER',
            url: '/api/v1/media/stickers/wave.webp',
            mediaKey: null,
            stickerId: '77777777-7777-4777-8777-777777777777',
            label: 'Oi',
            width: null,
            height: null,
          },
          createdAt: '2026-12-23T12:20:00.000Z',
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Figurinha')).toBeInTheDocument();
    });

    act(() => {
      emitServer(MESSAGING_WS_EVENTS.DM_MESSAGE_NEW, {
        message: {
          id: 'm-toast-gif',
          conversationId: convA,
          sender: OTHER_USER,
          content: '',
          attachment: {
            type: 'GIF',
            url: '/api/v1/media/gifs/party.gif',
            mediaKey: null,
            stickerId: null,
            label: 'Festa',
            width: 300,
            height: 200,
          },
          createdAt: '2026-12-23T12:21:00.000Z',
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByText('GIF')).toBeInTheDocument();
    });
  });
});
