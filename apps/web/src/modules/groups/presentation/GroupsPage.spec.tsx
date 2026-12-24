import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  VoiceBridgeContext,
  type VoiceBridgeValue,
} from '../../../shared/domain/voice-bridge';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import type { ChannelsApi } from '../../channels/infrastructure/channels.api';
import type { MessagingApi } from '../../messaging/infrastructure/messaging.api';
import type { GroupsApi } from '../infrastructure/groups.api';
import { GroupsPage } from './GroupsPage';

const currentUser = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'marina',
  displayName: 'Marina',
  email: 'marina@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

function LocationDisplay() {
  const loc = useLocation();
  return <div data-testid="loc">{loc.pathname + loc.search}</div>;
}

describe('GroupsPage (Liquid Glass)', () => {
  it('collapses Members by default, expands on toggle, shows voice cards without duplicated error banner, joins voice and sends messages', async () => {
    const user = userEvent.setup();
    const joinChannelMock = vi.fn().mockResolvedValue(undefined);

    const groupId = 'gggg1111-1111-4111-8111-111111111111';
    const textChannelId = 'cccc1111-1111-4111-8111-111111111111';
    const voiceChannelId = 'vvvv1111-1111-4111-8111-111111111111';
    const memberLucasId = '22222222-2222-4222-8222-222222222222';

    const voiceBridgeValue: VoiceBridgeValue = {
      enabled: true,
      activeChannelId: null,
      activeChannelName: null,
      roomState: null,
      occupancyByChannel: {
        [voiceChannelId]: {
          channelId: voiceChannelId,
          activeScreenShareUserId: memberLucasId,
          participants: [
            {
              userId: memberLucasId,
              username: 'lucas',
              displayName: 'Lucas Call',
              avatarUrl: null,
              muted: true,
              deafened: false,
              speaking: true,
              screenSharing: true,
              joinedAt: '2026-12-23T12:00:00.000Z',
            },
          ],
        },
      },
      joiningChannelId: null,
      muted: false,
      deafened: false,
      screenSharing: false,
      stageExpanded: false,
      error: 'Erro de voz exibido apenas no VoiceDock',
      joinChannel: joinChannelMock,
      leaveChannel: vi.fn(),
      toggleMute: vi.fn(),
      toggleDeafen: vi.fn(),
      startScreenShare: vi.fn(),
      stopScreenShare: vi.fn(),
      toggleStageExpanded: vi.fn(),
      setStageExpanded: vi.fn(),
      clearError: vi.fn(),
    };

    const fakeGroupsApi = {
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: groupId,
            name: 'Dev Squad',
            description: 'Grupo de estudos',
            inviteCode: 'VOXA1234',
            ownerId: currentUser.id,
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
          description: 'Grupo de estudos',
          inviteCode: 'VOXA1234',
          ownerId: currentUser.id,
          myRole: 'OWNER',
          memberCount: 2,
          createdAt: '2026-12-23T12:00:00.000Z',
          channels: [
            {
              id: textChannelId,
              groupId,
              name: 'geral',
              type: 'TEXT',
              maxParticipants: null,
              activeVoiceCount: 0,
              createdAt: '2026-12-23T12:00:00.000Z',
            },
            {
              id: voiceChannelId,
              groupId,
              name: 'Sala Geral',
              type: 'VOICE',
              maxParticipants: 10,
              activeVoiceCount: 1,
              createdAt: '2026-12-23T12:00:00.000Z',
            },
          ],
        },
      }),
      members: vi.fn().mockResolvedValue({
        items: [
          {
            user: {
              id: currentUser.id,
              username: currentUser.username,
              displayName: currentUser.displayName,
              avatarUrl: null,
              online: true,
            },
            role: 'OWNER',
            joinedAt: '2026-12-23T12:00:00.000Z',
          },
          {
            user: {
              id: memberLucasId,
              username: 'lucas',
              displayName: 'Lucas',
              avatarUrl: null,
              online: true,
            },
            role: 'MEMBER',
            joinedAt: '2026-12-23T12:01:00.000Z',
          },
        ],
      }),
    } as unknown as GroupsApi;

    const fakeMessagingApi = {
      listChannelMessages: vi.fn().mockResolvedValue({
        items: [],
        nextCursor: null,
      }),
    } as unknown as MessagingApi;

    const emitWithAckMock = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        message: {
          id: 'mmmm1111-1111-4111-8111-111111111111',
          channelId: textChannelId,
          author: {
            id: currentUser.id,
            username: currentUser.username,
            displayName: currentUser.displayName,
            avatarUrl: null,
            online: true,
          },
          content: 'Oi pessoal!',
          createdAt: '2026-12-23T12:05:00.000Z',
        },
      },
    });

    const fakeSocket = {
      isConnected: () => true,
      on: vi.fn(() => () => {}),
      emitWithAck: emitWithAckMock,
    } as unknown as SocketClient;

    render(
      <MemoryRouter initialEntries={['/groups']}>
        <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
          <VoiceBridgeContext.Provider value={voiceBridgeValue}>
            <Routes>
              <Route
                path="/groups/*"
                element={
                  <GroupsPage
                    api={fakeGroupsApi}
                    channelsClient={{} as ChannelsApi}
                    messagingClient={fakeMessagingApi}
                    socket={fakeSocket}
                  />
                }
              />
              <Route path="/dms" element={<LocationDisplay />} />
            </Routes>
          </VoiceBridgeContext.Provider>
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Sala Geral')).toBeInTheDocument();
    });

    // No duplicate voiceBridge.error banner inside GroupsPage
    expect(
      screen.queryByText('Erro de voz exibido apenas no VoiceDock'),
    ).not.toBeInTheDocument();

    // Voice card details
    expect(screen.getByText('AO VIVO')).toBeInTheDocument();
    expect(screen.getByText('1/10')).toBeInTheDocument();
    expect(screen.getByText('Lucas Call')).toBeInTheDocument();

    // Members panel starts collapsed
    const membersBtn = screen.getByRole('button', { name: /membros \(2\)/i });
    expect(membersBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('button', { name: /enviar mensagem para lucas/i }),
    ).not.toBeInTheDocument();

    // Click voice channel -> invokes useVoiceBridge().joinChannel
    await user.click(screen.getByRole('button', { name: /sala geral/i }));
    expect(joinChannelMock).toHaveBeenCalledWith(voiceChannelId, 'Sala Geral');

    // Send text message in #geral
    await user.type(
      screen.getByLabelText(/enviar mensagem em #geral/i),
      'Oi pessoal!',
    );
    await user.click(screen.getByRole('button', { name: /^enviar$/i }));

    await waitFor(() => {
      expect(screen.getByText('Oi pessoal!')).toBeInTheDocument();
    });

    // Expand Members panel and trigger "Enviar mensagem"
    await user.click(membersBtn);
    expect(membersBtn).toHaveAttribute('aria-expanded', 'true');
    const dmBtn = screen.getByRole('button', { name: /enviar mensagem para lucas/i });
    await user.click(dmBtn);

    await waitFor(() => {
      expect(screen.getByTestId('loc').textContent).toBe(`/dms?userId=${memberLucasId}`);
    });
  });

  it('renders 2-column spaces rail with multiple spaces, switches active space and shows compact invite bar', async () => {
    const user = userEvent.setup();
    const g1 = 'gggg1111-1111-4111-8111-111111111111';
    const g2 = 'gggg2222-2222-4222-8222-222222222222';
    const ch1 = 'cccc1111-1111-4111-8111-111111111111';
    const ch2 = 'cccc2222-2222-4222-8222-222222222222';

    const voiceBridgeValue: VoiceBridgeValue = {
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

    const fakeGroupsApi = {
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: g1,
            name: 'Dev Squad',
            description: 'Espaço de engenharia',
            inviteCode: 'CODE1111',
            ownerId: currentUser.id,
            myRole: 'OWNER',
            memberCount: 1,
            createdAt: '2026-12-23T12:00:00.000Z',
          },
          {
            id: g2,
            name: 'Design Lab',
            description: 'Espaço de design',
            inviteCode: 'CODE2222',
            ownerId: '99999999-9999-4999-8999-999999999999',
            myRole: 'MEMBER',
            memberCount: 2,
            createdAt: '2026-12-23T12:00:00.000Z',
          },
        ],
      }),
      details: vi.fn().mockImplementation(async (id: string) => ({
        group:
          id === g1
            ? {
                id: g1,
                name: 'Dev Squad',
                description: 'Espaço de engenharia',
                inviteCode: 'CODE1111',
                ownerId: currentUser.id,
                myRole: 'OWNER',
                memberCount: 1,
                createdAt: '2026-12-23T12:00:00.000Z',
                channels: [
                  {
                    id: ch1,
                    groupId: g1,
                    name: 'geral',
                    type: 'TEXT',
                    maxParticipants: null,
                    activeVoiceCount: 0,
                    createdAt: '2026-12-23T12:00:00.000Z',
                  },
                ],
              }
            : {
                id: g2,
                name: 'Design Lab',
                description: 'Espaço de design',
                inviteCode: 'CODE2222',
                ownerId: '99999999-9999-4999-8999-999999999999',
                myRole: 'MEMBER',
                memberCount: 2,
                createdAt: '2026-12-23T12:00:00.000Z',
                channels: [
                  {
                    id: ch2,
                    groupId: g2,
                    name: 'critica',
                    type: 'TEXT',
                    maxParticipants: null,
                    activeVoiceCount: 0,
                    createdAt: '2026-12-23T12:00:00.000Z',
                  },
                ],
              },
      })),
      members: vi.fn().mockResolvedValue({ items: [] }),
    } as unknown as GroupsApi;

    const fakeMessagingApi = {
      listChannelMessages: vi.fn().mockResolvedValue({
        items: [],
        nextCursor: null,
      }),
    } as unknown as MessagingApi;

    const fakeSocket = {
      isConnected: () => true,
      on: vi.fn(() => () => {}),
      emitWithAck: vi.fn(),
    } as unknown as SocketClient;

    render(
      <MemoryRouter initialEntries={['/groups']}>
        <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
          <VoiceBridgeContext.Provider value={voiceBridgeValue}>
            <Routes>
              <Route
                path="/groups/*"
                element={
                  <GroupsPage
                    api={fakeGroupsApi}
                    channelsClient={{} as ChannelsApi}
                    messagingClient={fakeMessagingApi}
                    socket={fakeSocket}
                  />
                }
              />
            </Routes>
          </VoiceBridgeContext.Provider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const rail = await screen.findByRole('navigation', { name: /meus espaços/i });
    expect(rail).toBeInTheDocument();

    const firstSpaceBtn = await screen.findByRole('button', { name: /dev squad/i });
    expect(firstSpaceBtn).toHaveAttribute('aria-current', 'true');
    expect(await screen.findByText('CODE1111')).toBeInTheDocument();

    const secondSpaceBtn = screen.getByRole('button', { name: /design lab/i });
    await user.click(secondSpaceBtn);

    await waitFor(() => {
      expect(secondSpaceBtn).toHaveAttribute('aria-current', 'true');
      expect(screen.getByText('CODE2222')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: '#critica' })).toBeInTheDocument();
    });
  });
});
