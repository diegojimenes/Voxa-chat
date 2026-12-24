import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import type { FeedApi } from '../../feed/infrastructure/feed.api';
import type { ProfileApi } from '../infrastructure/profile.api';
import { ProfilePage } from './ProfilePage';

const currentUser = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'marina',
  displayName: 'Marina',
  email: 'marina@voxa.dev',
  avatarUrl: null,
  online: true,
  bio: 'Desenvolvedora no Voxa',
  followersCount: 5,
  followingCount: 3,
  connectionsCount: 2,
  createdAt: '2026-12-23T12:00:00.000Z',
};

const otherUserId = '22222222-2222-4222-8222-222222222222';
const connId = '33333333-3333-4333-8333-333333333333';

function makeFakeSocket(): SocketClient {
  return {
    isConnected: () => true,
    on: vi.fn(() => () => {}),
    emitWithAck: vi.fn(),
  } as unknown as SocketClient;
}

describe('ProfilePage (Onda 22B)', () => {
  it('exibe próprio perfil com bio, contadores e edita bio no ProfileModal', async () => {
    const user = userEvent.setup();
    const updateProfileMock = vi.fn().mockResolvedValue({
      user: {
        ...currentUser,
        displayName: 'Marina Dev',
        bio: 'Nova bio atualizada',
      },
    });

    const fakeAuthApi = {
      updateProfile: updateProfileMock,
    } as unknown as AuthApi;

    const fakeProfileApi = {
      getProfile: vi.fn().mockResolvedValue({
        user: {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName,
          avatarUrl: null,
          online: true,
          bio: currentUser.bio,
          followersCount: 5,
          followingCount: 3,
          connectionsCount: 2,
          createdAt: currentUser.createdAt,
        },
        relationship: {
          isSelf: true,
          isFollowing: false,
          isFollowedBy: false,
          connectionStatus: 'NONE',
          connectionId: null,
          connectionSource: null,
          dmConversationId: null,
        },
      }),
    } as unknown as ProfileApi;

    const fakePostsApi = {
      listUserPosts: vi.fn().mockResolvedValue({
        items: [],
        nextCursor: null,
      }),
    } as unknown as FeedApi;

    render(
      <MemoryRouter initialEntries={['/u/marina']}>
        <AuthProvider api={fakeAuthApi} initialUser={currentUser} initialToken="jwt">
          <Routes>
            <Route
              path="/u/:username"
              element={
                <ProfilePage
                  api={fakeProfileApi}
                  postsApi={fakePostsApi}
                  socket={makeFakeSocket()}
                />
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Desenvolvedora no Voxa')).toBeInTheDocument();
    expect(screen.getByText('Seguidores')).toBeInTheDocument();
    expect(screen.getByText('Seguindo')).toBeInTheDocument();
    expect(screen.getByText('Conexões')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /editar perfil/i }));

    const bioInput = screen.getByLabelText(/^bio$/i);
    expect(bioInput).toHaveAttribute('maxLength', '220');
    await user.clear(bioInput);
    await user.type(bioInput, 'Nova bio atualizada');

    const nameInput = screen.getByLabelText(/nome de exibição/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Marina Dev');

    await user.click(screen.getByRole('button', { name: /salvar alterações/i }));

    await waitFor(() => {
      expect(updateProfileMock).toHaveBeenCalledWith({
        displayName: 'Marina Dev',
        avatarUrl: null,
        bio: 'Nova bio atualizada',
      });
    });

    expect(await screen.findByText('Nova bio atualizada')).toBeInTheDocument();
  });

  it('distingue Seguir de Conectar, aceita pedido recebido e mostra 404 amigável', async () => {
    const user = userEvent.setup();

    const fakeProfileApi = {
      getProfile: vi
        .fn()
        .mockResolvedValueOnce({
          user: {
            id: otherUserId,
            username: 'lucas',
            displayName: 'Lucas',
            avatarUrl: null,
            online: true,
            bio: 'Curto música e código',
            followersCount: 10,
            followingCount: 4,
            connectionsCount: 1,
            createdAt: '2026-12-23T12:00:00.000Z',
          },
          relationship: {
            isSelf: false,
            isFollowing: false,
            isFollowedBy: true,
            connectionStatus: 'PENDING_RECEIVED',
            connectionId: connId,
            connectionSource: 'PROFILE',
            dmConversationId: null,
          },
        })
        .mockRejectedValueOnce(
          new ApiError(404, 'USER_NOT_FOUND', 'Usuário não encontrado'),
        ),
      followUser: vi.fn().mockResolvedValue({
        userId: otherUserId,
        following: true,
        followersCount: 11,
        followingCount: 4,
        actorFollowingCount: 4,
      }),
      acceptConnection: vi.fn().mockResolvedValue({
        connection: {
          id: connId,
          peer: {
            id: otherUserId,
            username: 'lucas',
            displayName: 'Lucas',
            avatarUrl: null,
            online: true,
          },
          requesterId: otherUserId,
          status: 'ACCEPTED',
          viewerStatus: 'CONNECTED',
          source: 'PROFILE',
          createdAt: '2026-12-24T00:00:00.000Z',
          updatedAt: '2026-12-24T00:05:00.000Z',
          acceptedAt: '2026-12-24T00:05:00.000Z',
        },
      }),
    } as unknown as ProfileApi;

    const fakePostsApi = {
      listUserPosts: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    } as unknown as FeedApi;

    const first = render(
      <MemoryRouter initialEntries={['/u/lucas']}>
        <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
          <Routes>
            <Route
              path="/u/:username"
              element={
                <ProfilePage
                  api={fakeProfileApi}
                  postsApi={fakePostsApi}
                  socket={makeFakeSocket()}
                />
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Curto música e código')).toBeInTheDocument();
    expect(
      screen.getByText(/enviou um pedido de conexão para você/i),
    ).toBeInTheDocument();

    // Seguir unilateral
    await user.click(screen.getByRole('button', { name: /^seguir$/i }));
    expect(fakeProfileApi.followUser).toHaveBeenCalledWith(otherUserId);
    expect(
      await screen.findByRole('button', { name: /^seguindo$/i }),
    ).toBeInTheDocument();

    // Aceitar conexão bilateral
    await user.click(screen.getByRole('button', { name: /aceitar conexão/i }));
    expect(fakeProfileApi.acceptConnection).toHaveBeenCalledWith(connId);
    expect(await screen.findByText('Conectados')).toBeInTheDocument();
    first.unmount();

    // Perfil 404
    render(
      <MemoryRouter initialEntries={['/u/desconhecido']}>
        <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
          <Routes>
            <Route
              path="/u/:username"
              element={
                <ProfilePage
                  api={fakeProfileApi}
                  postsApi={fakePostsApi}
                  socket={makeFakeSocket()}
                />
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/usuário não encontrado/i),
    ).toBeInTheDocument();
  });
});
