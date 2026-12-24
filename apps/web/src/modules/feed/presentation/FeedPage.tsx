import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  IconCompass,
  IconExternalLink,
  IconHeart,
  IconMessageCircle,
  IconTrash2,
  IconUserCheck,
  IconUserPlus,
  IconX,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import type { PostDto, StickerDto } from '../domain/feed.types';
import { feedApi, type FeedApi } from '../infrastructure/feed.api';
import { FeedCommentsSection } from './components/FeedCommentsSection';
import { FeedComposer } from './components/FeedComposer';
import { FeedEmbedCard } from './components/FeedEmbedCard';
import { FeedPeoplePanel } from './components/FeedPeoplePanel';
import './feed.css';

export interface FeedPageProps {
  api?: FeedApi;
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'agora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours} h`;
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function formatFullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR');
}

export function FeedPage({ api = feedApi }: FeedPageProps) {
  const { user: currentUser } = useAuth();
  const [posts, setPosts] = useState<PostDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [likingMap, setLikingMap] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openCommentsMap, setOpenCommentsMap] = useState<Record<string, boolean>>({});
  const [stickersCache, setStickersCache] = useState<StickerDto[] | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption: string | null;
  } | null>(null);

  const [followStateMap, setFollowStateMap] = useState<Record<string, boolean>>({});
  const [followInFlight, setFollowInFlight] = useState<Record<string, boolean>>({});
  const [followingCount, setFollowingCount] = useState<number>(
    currentUser?.followingCount ?? 0,
  );
  const [followersCount] = useState<number>(currentUser?.followersCount ?? 0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    try {
      const page = await api.listPosts(null, 20, 'following');
      setPosts(page.items);
      setNextCursor(page.nextCursor);
      setFollowStateMap((prev) => {
        const next = { ...prev };
        for (const post of page.items) {
          if (
            post.author.id !== currentUser?.id &&
            typeof post.author.isFollowing === 'boolean' &&
            next[post.author.id] === undefined
          ) {
            next[post.author.id] = post.author.isFollowing;
          }
        }
        return next;
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }, [api, currentUser?.id]);

  useEffect(() => {
    void fetchFeed();
  }, [fetchFeed]);

  useEffect(() => {
    if (!lightbox) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setLightbox(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [lightbox]);

  const handleLoadStickers = useCallback(async (): Promise<StickerDto[]> => {
    if (stickersCache !== null) return stickersCache;
    if (typeof api.listStickers !== 'function') {
      setStickersCache([]);
      return [];
    }
    try {
      const res = await api.listStickers('all');
      setStickersCache(res.items);
      return res.items;
    } catch {
      setStickersCache([]);
      return [];
    }
  }, [api, stickersCache]);

  const handleToggleFollow = useCallback(
    async (targetUserId: string, currentlyFollowing: boolean) => {
      if (followInFlight[targetUserId]) return;
      if (typeof api.followUser !== 'function' || typeof api.unfollowUser !== 'function') {
        return;
      }

      setFollowInFlight((prev) => ({ ...prev, [targetUserId]: true }));
      setFollowStateMap((prev) => ({ ...prev, [targetUserId]: !currentlyFollowing }));
      setFollowingCount((prev) => Math.max(0, prev + (currentlyFollowing ? -1 : 1)));
      setError(null);

      try {
        const res = currentlyFollowing
          ? await api.unfollowUser(targetUserId)
          : await api.followUser(targetUserId);
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: res.following }));
        await fetchFeed();
      } catch (err) {
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: currentlyFollowing }));
        setFollowingCount((prev) => Math.max(0, prev + (currentlyFollowing ? 1 : -1)));
        setError(
          err instanceof ApiError
            ? err.message
            : 'Não foi possível atualizar o status de seguir.',
        );
      } finally {
        setFollowInFlight((prev) => ({ ...prev, [targetUserId]: false }));
      }
    },
    [api, fetchFeed, followInFlight],
  );

  const handleToggleLike = async (post: PostDto) => {
    if (likingMap[post.id]) return;

    setLikingMap((prev) => ({ ...prev, [post.id]: true }));
    setError(null);
    try {
      const res = post.likedByMe
        ? await api.unlikePost(post.id)
        : await api.likePost(post.id);
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? {
                ...item,
                likesCount: res.likesCount,
                likedByMe: res.likedByMe,
              }
            : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível atualizar a curtida.',
      );
    } finally {
      setLikingMap((prev) => ({ ...prev, [post.id]: false }));
    }
  };

  const handleConfirmDelete = async (postId: string) => {
    setDeletingId(postId);
    setError(null);
    try {
      await api.deletePost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Não foi possível excluir o post.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.listPosts(nextCursor, 20, 'following');
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.items.filter((p) => !seen.has(p.id))];
      });
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível carregar mais posts.',
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCommentsCountChange = useCallback(
    (postId: string, nextCount: number) => {
      setPosts((prev) =>
        prev.map((item) =>
          item.id === postId ? { ...item, commentsCount: nextCount } : item,
        ),
      );
    },
    [],
  );

  return (
    <div className="voxa-feed-shell">
      <div className="voxa-feed-main">
        <header className="voxa-feed-header">
          <h1 className="voxa-feed-header__title" aria-label="Feed da Comunidade">
            Feed
          </h1>
          <p className="voxa-feed-header__subtitle">
            Posts seus e de quem você segue.
          </p>
        </header>

        {error ? (
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        ) : null}

        <FeedComposer
          api={api}
          currentUser={currentUser}
          onPostCreated={(post) => setPosts((prev) => [post, ...prev])}
          onError={setError}
        />

        {loading && posts.length === 0 ? (
          <div className="voxa-feed-loading">
            <Spinner label="Carregando feed..." />
          </div>
        ) : posts.length === 0 ? (
          <div className="voxa-feed-empty voxa-glass-reading">
            <EmptyState
              icon={<IconCompass size={26} />}
              badge="Feed"
              title="Seu feed está começando"
              description="Publique algo acima ou siga amigos pelo @ para ver os posts deles aqui."
              action={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => searchInputRef.current?.focus()}
                >
                  Buscar amigos
                </Button>
              }
            />
          </div>
        ) : (
          <div className="voxa-feed-list">
            {posts.map((post) => {
              const isOwn = currentUser?.id === post.author.id;
              const isLiking = Boolean(likingMap[post.id]);
              const commentsOpen = Boolean(openCommentsMap[post.id]);
              const hasRichMedia = Boolean(post.imageUrl || post.embed);
              const commentsCount = post.commentsCount ?? 0;
              const isFollowingAuthor =
                followStateMap[post.author.id] ??
                Boolean(post.author.isFollowing);
              const isFollowBusy = Boolean(followInFlight[post.author.id]);

              return (
                <article
                  key={post.id}
                  className="voxa-post-card voxa-glass-reading"
                >
                  <header className="voxa-post-card__head">
                    <div className="voxa-post-card__author">
                      <Avatar
                        displayName={post.author.displayName}
                        avatarUrl={post.author.avatarUrl}
                        size={38}
                        online={post.author.online}
                      />
                      <div className="voxa-post-card__author-meta">
                        <div className="voxa-post-card__author-row">
                          <span className="voxa-post-card__name">
                            {post.author.displayName}
                          </span>
                          <span className="voxa-post-card__handle">
                            @{post.author.username}
                          </span>
                          {isOwn ? <Badge tone="accent">Você</Badge> : null}
                        </div>
                        <time
                          className="voxa-post-card__date"
                          dateTime={post.createdAt}
                          title={formatFullDate(post.createdAt)}
                        >
                          {formatRelativeDate(post.createdAt)}
                        </time>
                      </div>
                    </div>

                    <div className="voxa-post-card__head-right">
                      {isOwn ? (
                        confirmDeleteId === post.id ? (
                          <div className="voxa-post-confirm">
                            <span className="voxa-post-confirm__label">
                              Excluir este post?
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={deletingId === post.id}
                            >
                              Cancelar
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                void handleConfirmDelete(post.id);
                              }}
                              disabled={deletingId === post.id}
                            >
                              {deletingId === post.id
                                ? 'Excluindo...'
                                : 'Confirmar exclusão'}
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Excluir"
                            onClick={() => setConfirmDeleteId(post.id)}
                          >
                            <IconTrash2 size={14} />
                            <span>Excluir</span>
                          </Button>
                        )
                      ) : (
                        <button
                          type="button"
                          className={`voxa-post-follow-btn ${
                            isFollowingAuthor
                              ? 'voxa-post-follow-btn--following'
                              : ''
                          }`.trim()}
                          disabled={isFollowBusy}
                          aria-pressed={isFollowingAuthor}
                          aria-label={
                            isFollowingAuthor
                              ? `Seguindo ${post.author.displayName}`
                              : `Seguir ${post.author.displayName}`
                          }
                          onClick={() => {
                            void handleToggleFollow(
                              post.author.id,
                              isFollowingAuthor,
                            );
                          }}
                        >
                          {isFollowingAuthor ? (
                            <>
                              <IconUserCheck size={13} />
                              <span>Seguindo</span>
                            </>
                          ) : (
                            <>
                              <IconUserPlus size={13} />
                              <span>Seguir</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </header>

                  {!hasRichMedia && post.content ? (
                    <p className="voxa-post-card__text voxa-post-card__text--editorial">
                      {post.content}
                    </p>
                  ) : null}

                  {hasRichMedia ? (
                    <FeedEmbedCard
                      imageUrl={post.imageUrl}
                      embed={post.embed ?? null}
                      caption={post.content}
                      onOpenLightbox={(url, caption) =>
                        setLightbox({ url, caption })
                      }
                    />
                  ) : null}

                  <div className="voxa-post-card__actions">
                    <button
                      type="button"
                      className={`voxa-like-btn ${
                        post.likedByMe ? 'voxa-like-btn--active' : ''
                      }`.trim()}
                      onClick={() => {
                        void handleToggleLike(post);
                      }}
                      disabled={isLiking}
                      aria-pressed={post.likedByMe}
                      aria-label={
                        post.likedByMe
                          ? `Curtido (${post.likesCount})`
                          : `Curtir (${post.likesCount})`
                      }
                    >
                      <IconHeart
                        size={17}
                        filled={post.likedByMe}
                        className="voxa-like-btn__icon"
                      />
                      <span className="voxa-tabular">{post.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      className={`voxa-comment-btn ${
                        commentsOpen ? 'voxa-comment-btn--active' : ''
                      }`.trim()}
                      onClick={() =>
                        setOpenCommentsMap((prev) => ({
                          ...prev,
                          [post.id]: !prev[post.id],
                        }))
                      }
                      aria-expanded={commentsOpen}
                      aria-label={`Comentários (${commentsCount})`}
                    >
                      <IconMessageCircle size={17} />
                      <span className="voxa-tabular">{commentsCount}</span>
                    </button>
                  </div>

                  {hasRichMedia && post.content ? (
                    <p className="voxa-post-card__caption">
                      <strong className="voxa-post-card__caption-author">
                        {post.author.displayName}
                      </strong>{' '}
                      <span>{post.content}</span>
                    </p>
                  ) : null}

                  <FeedCommentsSection
                    postId={post.id}
                    postAuthorId={post.author.id}
                    commentsCount={commentsCount}
                    api={api}
                    currentUserId={currentUser?.id}
                    composerOpen={commentsOpen}
                    onCommentsCountChange={handleCommentsCountChange}
                    stickers={stickersCache}
                    onLoadStickers={handleLoadStickers}
                  />
                </article>
              );
            })}
          </div>
        )}

        {nextCursor ? (
          <div className="voxa-feed-more">
            <Button
              variant="secondary"
              onClick={() => {
                void handleLoadMore();
              }}
              disabled={loadingMore}
            >
              {loadingMore ? 'Carregando...' : 'Carregar mais'}
            </Button>
          </div>
        ) : null}
      </div>

      <aside className="voxa-feed-aside">
        <FeedPeoplePanel
          api={api}
          currentUserId={currentUser?.id}
          followingCount={followingCount}
          followersCount={followersCount}
          followStateMap={followStateMap}
          followInFlight={followInFlight}
          onToggleFollow={handleToggleFollow}
          searchInputRef={searchInputRef}
        />
      </aside>

      {lightbox ? (
        <div
          className="voxa-feed-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Visualizador de imagem do feed"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setLightbox(null);
            }
          }}
        >
          <div className="voxa-feed-lightbox__topbar">
            <a
              className="voxa-feed-lightbox__open"
              href={lightbox.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconExternalLink size={15} />
              <span>Abrir original</span>
            </a>
            <button
              type="button"
              className="voxa-feed-lightbox__close"
              onClick={() => setLightbox(null)}
              aria-label="Fechar imagem"
              title="Fechar imagem"
            >
              <IconX size={18} />
            </button>
          </div>
          <img
            src={lightbox.url}
            alt={lightbox.caption || 'Imagem ampliada'}
            className="voxa-feed-lightbox__img"
          />
          {lightbox.caption ? (
            <p className="voxa-feed-lightbox__caption">{lightbox.caption}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
