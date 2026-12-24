import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import type { FeedApi } from '../infrastructure/feed.api';
import { FeedPage } from './FeedPage';

const currentUser = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'marina',
  displayName: 'Marina',
  email: 'marina@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

const otherUser = {
  id: '22222222-2222-4222-8222-222222222222',
  username: 'lucas',
  displayName: 'Lucas',
  avatarUrl: null,
  online: false,
};

describe('FeedPage (Liquid Glass)', () => {
  it('blocks empty post, supports accessible image upload, renders no comments UI, handles likes with in-flight lock and accented delete confirmation', async () => {
    const user = userEvent.setup();
    let resolveLike:
      | ((val: { postId: string; likesCount: number; likedByMe: boolean }) => void)
      | null = null;

    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }

    const fakeFeedApi = {
      listPosts: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'aaaa1111-1111-4111-8111-111111111111',
            author: {
              id: currentUser.id,
              username: currentUser.username,
              displayName: currentUser.displayName,
              avatarUrl: null,
              online: true,
            },
            content: 'Meu primeiro post no Voxa',
            imageUrl: null,
            likesCount: 0,
            likedByMe: false,
            createdAt: '2026-12-23T12:05:00.000Z',
          },
          {
            id: 'bbbb2222-2222-4222-8222-222222222222',
            author: otherUser,
            content: 'Post de outro usuario',
            imageUrl: null,
            likesCount: 3,
            likedByMe: false,
            createdAt: '2026-12-23T12:00:00.000Z',
          },
        ],
        nextCursor: null,
      }),
      createPost: vi.fn().mockResolvedValue({
        post: {
          id: 'cccc3333-3333-4333-8333-333333333333',
          author: {
            id: currentUser.id,
            username: currentUser.username,
            displayName: currentUser.displayName,
            avatarUrl: null,
            online: true,
          },
          content: 'Foto da turma',
          imageUrl: '/api/v1/media/feed/2026/12/foto.png',
          likesCount: 0,
          likedByMe: false,
          createdAt: '2026-12-23T12:06:00.000Z',
        },
      }),
      likePost: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveLike = resolve;
          }),
      ),
      unlikePost: vi.fn(),
      deletePost: vi.fn().mockResolvedValue(undefined),
      uploadMedia: vi.fn().mockResolvedValue({
        mediaKey: 'feed/2026/12/foto.png',
        url: '/api/v1/media/feed/2026/12/foto.png',
        mimeType: 'image/png',
        sizeBytes: 128,
      }),
    } as unknown as FeedApi;

    render(
      <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
        <FeedPage api={fakeFeedApi} />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Meu primeiro post no Voxa')).toBeInTheDocument();
    });

    // Zero comments UI in MVP
    expect(screen.queryByText(/coment/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/coment/i)).not.toBeInTheDocument();

    // Block empty post submission
    await user.type(screen.getByLabelText(/novo post no feed/i), '   ');
    await user.click(screen.getByRole('button', { name: /publicar/i }));
    expect(
      screen.getByText(/escreva um texto ou anexe uma imagem/i),
    ).toBeInTheDocument();
    expect(fakeFeedApi.createPost).not.toHaveBeenCalled();

    // Accessible image upload + preview + publish
    const fileInput = screen.getByLabelText(/adicionar imagem/i);
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'foto.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);
    expect(
      screen.getByAltText(/prévia da imagem selecionada/i),
    ).toBeInTheDocument();

    const textarea = screen.getByLabelText(/novo post no feed/i);
    await user.clear(textarea);
    await user.type(textarea, 'Foto da turma');
    await user.click(screen.getByRole('button', { name: /publicar/i }));

    await waitFor(() => {
      expect(fakeFeedApi.uploadMedia).toHaveBeenCalledWith(pngFile);
      expect(screen.getByText('Foto da turma')).toBeInTheDocument();
    });

    // In-flight lock prevents duplicate like calls on rapid clicks
    const likeButtons = screen.getAllByRole('button', { name: /curtir/i });
    await user.click(likeButtons[1]!);
    await user.click(likeButtons[1]!);
    expect(fakeFeedApi.likePost).toHaveBeenCalledTimes(1);

    resolveLike!({
      postId: 'aaaa1111-1111-4111-8111-111111111111',
      likesCount: 1,
      likedByMe: true,
    });
    await waitFor(() => {
      const likedBtn = screen.getByRole('button', { name: /curtido \(1\)/i });
      expect(likedBtn).toHaveAttribute('aria-pressed', 'true');
    });

    // Author-only delete with accented confirmation
    const deleteButtons = screen.getAllByRole('button', { name: /^excluir$/i });
    expect(deleteButtons).toHaveLength(2); // currentUser owns Foto da turma & Meu primeiro post
    await user.click(deleteButtons[1]!);
    await user.click(screen.getByRole('button', { name: /confirmar exclusão/i }));

    expect(fakeFeedApi.deletePost).toHaveBeenCalledWith(
      'aaaa1111-1111-4111-8111-111111111111',
    );
    await waitFor(() => {
      expect(screen.queryByText('Meu primeiro post no Voxa')).not.toBeInTheDocument();
    });
  });
});
