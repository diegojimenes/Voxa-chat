import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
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
  isFollowing: false,
};

const friendUser = {
  id: '33333333-3333-4333-8333-333333333333',
  username: 'ana',
  displayName: 'Ana',
  avatarUrl: null,
  online: true,
  isFollowing: false,
};

describe('FeedPage (Onda 20B — Estilo Instagram Liquid Glass)', () => {
  it('supports image upload, likes with in-flight lock, delete confirmation, follow/unfollow, rich embeds and comments with emoji/sticker', async () => {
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
            embed: null,
            likesCount: 0,
            likedByMe: false,
            commentsCount: 0,
            createdAt: '2026-12-23T12:05:00.000Z',
          },
          {
            id: 'bbbb2222-2222-4222-8222-222222222222',
            author: otherUser,
            content: 'Confira esse vídeo',
            imageUrl: null,
            embed: {
              provider: 'youtube',
              url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
              title: 'Vídeo Incrível',
              description: null,
              imageUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
              siteName: 'Canal Voxa',
              videoId: 'dQw4w9WgXcQ',
              embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
            },
            likesCount: 3,
            likedByMe: false,
            commentsCount: 0,
            createdAt: '2026-12-23T12:00:00.000Z',
          },
          {
            id: 'dddd4444-4444-4444-8444-444444444444',
            author: otherUser,
            content: 'Som na caixa',
            imageUrl: null,
            embed: {
              provider: 'spotify',
              url: 'https://open.spotify.com/track/12345',
              title: 'Faixa Top',
              description: null,
              imageUrl: null,
              siteName: 'Spotify',
              videoId: null,
              embedUrl: 'https://open.spotify.com/embed/track/12345',
            },
            likesCount: 1,
            likedByMe: false,
            commentsCount: 0,
            createdAt: '2026-12-23T11:55:00.000Z',
          },
          {
            id: 'eeee5555-5555-4555-8555-555555555555',
            author: otherUser,
            content: 'Artigo bom',
            imageUrl: null,
            embed: {
              provider: 'reddit',
              url: 'https://www.reddit.com/r/programming/comments/123/post',
              title: 'Discussão no Reddit',
              description: 'Resumo da thread',
              imageUrl: null,
              siteName: 'r/programming',
              videoId: null,
              embedUrl: null,
            },
            likesCount: 0,
            likedByMe: false,
            commentsCount: 0,
            createdAt: '2026-12-23T11:50:00.000Z',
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
          embed: null,
          likesCount: 0,
          likedByMe: false,
          commentsCount: 0,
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
      getUserSuggestions: vi.fn().mockResolvedValue({
        items: [friendUser],
      }),
      searchUsers: vi.fn().mockResolvedValue({
        items: [friendUser],
      }),
      followUser: vi.fn().mockResolvedValue({
        userId: friendUser.id,
        following: true,
        followersCount: 1,
        followingCount: 0,
        actorFollowingCount: 1,
      }),
      unfollowUser: vi.fn().mockResolvedValue({
        userId: friendUser.id,
        following: false,
        followersCount: 0,
        followingCount: 0,
      }),
      listComments: vi.fn().mockResolvedValue({
        items: [],
        nextCursor: null,
      }),
      createComment: vi
        .fn()
        .mockResolvedValueOnce({
          comment: {
            id: 'f1111111-1111-4111-8111-111111111111',
            postId: 'aaaa1111-1111-4111-8111-111111111111',
            author: {
              id: currentUser.id,
              username: currentUser.username,
              displayName: currentUser.displayName,
              avatarUrl: null,
              online: true,
            },
            content: '❤️',
            sticker: null,
            createdAt: '2026-12-24T10:00:00.000Z',
          },
          commentsCount: 1,
        })
        .mockResolvedValueOnce({
          comment: {
            id: 'f2222222-2222-4222-8222-222222222222',
            postId: 'aaaa1111-1111-4111-8111-111111111111',
            author: {
              id: currentUser.id,
              username: currentUser.username,
              displayName: currentUser.displayName,
              avatarUrl: null,
              online: true,
            },
            content: '',
            sticker: {
              stickerId: '99999999-9999-4999-8999-999999999999',
              url: '/api/v1/media/stickers/gg.png',
              label: 'GG',
            },
            createdAt: '2026-12-24T10:01:00.000Z',
          },
          commentsCount: 2,
        }),
      deleteComment: vi.fn().mockResolvedValue({
        postId: 'aaaa1111-1111-4111-8111-111111111111',
        commentId: 'f1111111-1111-4111-8111-111111111111',
        commentsCount: 1,
      }),
      listStickers: vi.fn().mockResolvedValue({
        items: [
          {
            id: '99999999-9999-4999-8999-999999999999',
            label: 'GG',
            url: '/api/v1/media/stickers/gg.png',
            ownerId: null,
            mediaKey: null,
            packName: 'Oficial',
            packSlug: 'oficial',
            isOfficial: true,
            createdAt: '2026-12-24T00:00:00.000Z',
          },
        ],
        officialCount: 1,
        personalCount: 0,
        maxPersonalStickers: 32,
      }),
    } as unknown as FeedApi;

    render(
      <MemoryRouter>
        <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
          <FeedPage api={fakeFeedApi} />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Meu primeiro post no Voxa')).toBeInTheDocument();
    });

    // Embeds: YouTube facade -> click Play opens iframe; Spotify iframe; Reddit OG card
    expect(screen.getByText('Vídeo Incrível')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reproduzir vídeo: vídeo incrível/i }));
    expect(screen.getByTitle('Vídeo Incrível')).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(screen.getByTitle('Faixa Top')).toHaveAttribute(
      'src',
      'https://open.spotify.com/embed/track/12345',
    );
    expect(screen.getByText('Discussão no Reddit').closest('a')).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );

    // Follow person in lateral panel + verify counter sync + profile links
    expect(screen.getByText(/seguindo 0 · seguidores 0/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ana/i })).toHaveAttribute('href', '/u/ana');
    const followAnaBtn = await screen.findByRole('button', { name: /seguir ana/i });
    await user.click(followAnaBtn);
    expect(fakeFeedApi.followUser).toHaveBeenCalledWith(friendUser.id);
    expect(
      await screen.findByRole('button', { name: /seguindo ana/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/seguindo 1 · seguidores 0/i)).toBeInTheDocument();

    // Block empty post submission
    await user.type(screen.getByLabelText(/novo post no feed/i), '   ');
    await user.click(screen.getByRole('button', { name: /publicar/i }));
    expect(
      screen.getByText(/escreva um texto, cole um link ou anexe uma imagem/i),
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

    // Comments: open composer, verify 300-char limit, send emoji without text, send sticker without text, delete comment
    const commentButtons = screen.getAllByRole('button', { name: /comentários \(0\)/i });
    await user.click(commentButtons[1]!); // Meu primeiro post no Voxa

    const commentInput = screen.getByLabelText('Escrever comentário');
    expect(commentInput).toHaveAttribute('maxLength', '300');

    await user.click(screen.getByRole('button', { name: /inserir emoji/i }));
    await user.click(screen.getByRole('button', { name: 'Enviar emoji ❤️' }));
    await waitFor(() => {
      expect(fakeFeedApi.createComment).toHaveBeenCalledWith(
        'aaaa1111-1111-4111-8111-111111111111',
        { content: '❤️' },
      );
    });

    await user.click(screen.getByRole('button', { name: /enviar figurinha/i }));
    await user.click(await screen.findByRole('button', { name: 'Enviar figurinha GG' }));
    await waitFor(() => {
      expect(fakeFeedApi.createComment).toHaveBeenCalledWith(
        'aaaa1111-1111-4111-8111-111111111111',
        { stickerId: '99999999-9999-4999-8999-999999999999' },
      );
    });

    // Delete first comment inline
    const deleteCommentBtns = screen.getAllByRole('button', {
      name: /excluir comentário/i,
    });
    await user.click(deleteCommentBtns[0]!);
    await user.click(screen.getByRole('button', { name: /^sim$/i }));
    expect(fakeFeedApi.deleteComment).toHaveBeenCalledWith(
      'aaaa1111-1111-4111-8111-111111111111',
      'f1111111-1111-4111-8111-111111111111',
    );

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
    expect(deleteButtons).toHaveLength(2);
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
