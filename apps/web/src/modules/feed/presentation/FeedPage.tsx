import { sanitizeSafeMediaHref, sanitizeSafeMediaSrc } from '../../../shared/infrastructure/http/server-url';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  Button,
  EmptyState,
  ErrorBanner,
  IconCompass,
  IconExternalLink,
  IconX,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import type { PostDto, StickerDto } from '../domain/feed.types';
import { feedApi, type FeedApi } from '../infrastructure/feed.api';
import { FeedComposer } from './components/FeedComposer';
import { FeedPeoplePanel } from './components/FeedPeoplePanel';
import { FeedPostCard } from './components/FeedPostCard';
import './feed.css';

export interface FeedPageProps {
  api?: FeedApi;
}

export function FeedPage({ api = feedApi }: FeedPageProps) {
  const { user: currentUser, patchUser } = useAuth();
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
  const [followersCount, setFollowersCount] = useState<number>(
    currentUser?.followersCount ?? 0,
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof currentUser?.followingCount === 'number') {
      setFollowingCount(currentUser.followingCount);
    }
    if (typeof currentUser?.followersCount === 'number') {
      setFollowersCount(currentUser.followersCount);
    }
  }, [currentUser?.followingCount, currentUser?.followersCount]);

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

      const optimisticFollowing = Math.max(
        0,
        followingCount + (currentlyFollowing ? -1 : 1),
      );
      setFollowInFlight((prev) => ({ ...prev, [targetUserId]: true }));
      setFollowStateMap((prev) => ({ ...prev, [targetUserId]: !currentlyFollowing }));
      setFollowingCount(optimisticFollowing);
      setError(null);

      try {
        const res = currentlyFollowing
          ? await api.unfollowUser(targetUserId)
          : await api.followUser(targetUserId);
        const authoritativeCount =
          typeof res.actorFollowingCount === 'number'
            ? res.actorFollowingCount
            : optimisticFollowing;
        setFollowStateMap((prev) => ({ ...prev, [targetUserId]: res.following }));
        setFollowingCount(authoritativeCount);
        patchUser({ followingCount: authoritativeCount });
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
    [api, fetchFeed, followInFlight, followingCount, patchUser],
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
            {posts.map((post) => (
              <FeedPostCard
                key={post.id}
                post={post}
                api={api}
                currentUserId={currentUser?.id}
                isLiking={Boolean(likingMap[post.id])}
                isConfirmingDelete={confirmDeleteId === post.id}
                isDeleting={deletingId === post.id}
                commentsOpen={Boolean(openCommentsMap[post.id])}
                isFollowingAuthor={
                  followStateMap[post.author.id] ??
                  Boolean(post.author.isFollowing)
                }
                isFollowBusy={Boolean(followInFlight[post.author.id])}
                stickers={stickersCache}
                onToggleLike={(target) => {
                  void handleToggleLike(target);
                }}
                onRequestDelete={setConfirmDeleteId}
                onCancelDelete={() => setConfirmDeleteId(null)}
                onConfirmDelete={(id) => {
                  void handleConfirmDelete(id);
                }}
                onToggleFollow={(uid, following) => {
                  void handleToggleFollow(uid, following);
                }}
                onToggleComments={(id) =>
                  setOpenCommentsMap((prev) => ({ ...prev, [id]: !prev[id] }))
                }
                onCommentsCountChange={handleCommentsCountChange}
                onLoadStickers={handleLoadStickers}
                onOpenLightbox={(url, caption) => setLightbox({ url, caption })}
              />
            ))}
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
            {sanitizeSafeMediaHref(lightbox.url) ? (
              <a
                className="voxa-feed-lightbox__open"
                href={sanitizeSafeMediaHref(lightbox.url) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
              >
                <IconExternalLink size={15} />
                <span>Abrir original</span>
              </a>
            ) : null}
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
          {sanitizeSafeMediaSrc(lightbox.url) ? (
            <img
              src={sanitizeSafeMediaSrc(lightbox.url) ?? undefined}
              alt={lightbox.caption || 'Imagem ampliada'}
              className="voxa-feed-lightbox__img"
              referrerPolicy="no-referrer"
            />
          ) : null}
          {lightbox.caption ? (
            <p className="voxa-feed-lightbox__caption">{lightbox.caption}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
