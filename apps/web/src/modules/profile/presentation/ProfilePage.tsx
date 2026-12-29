import { sanitizeSafeMediaHref, sanitizeSafeMediaSrc } from '../../../shared/infrastructure/http/server-url';
import {
  CONNECTION_WS_EVENTS,
  type PublicUserProfileResponseDto,
  type WsConnectionUpdatedEvent,
} from '@voxa/contracts';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  socketClient,
  type SocketClient,
} from '../../../shared/infrastructure/realtime/socket-client';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  IconArrowLeft,
  IconCheck,
  IconClock,
  IconEdit3,
  IconExternalLink,
  IconLink2,
  IconMessageCircle,
  IconUserCheck,
  IconUserPlus,
  IconUsers,
  IconX,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { ProfileModal } from '../../auth/presentation/ProfileModal';
import type { PostDto, StickerDto } from '../../feed/domain/feed.types';
import { feedApi, type FeedApi } from '../../feed/infrastructure/feed.api';
import { FeedPostCard } from '../../feed/presentation/components/FeedPostCard';
import { profileApi, type ProfileApi } from '../infrastructure/profile.api';
import './profile.css';

export interface ProfilePageProps {
  api?: ProfileApi;
  postsApi?: FeedApi;
  socket?: SocketClient;
}

export function ProfilePage({
  api = profileApi,
  postsApi = feedApi,
  socket = socketClient,
}: ProfilePageProps) {
  const { username = '' } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const { user: currentUser, patchUser } = useAuth();

  const [profile, setProfile] = useState<PublicUserProfileResponseDto | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);

  const [posts, setPosts] = useState<PostDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [likingMap, setLikingMap] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openCommentsMap, setOpenCommentsMap] = useState<Record<string, boolean>>({});
  const [stickersCache, setStickersCache] = useState<StickerDto[] | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    caption: string | null;
  } | null>(null);

  const [followBusy, setFollowBusy] = useState(false);
  const [connectionBusy, setConnectionBusy] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setNotFound(false);
    setError(null);
    try {
      const res = await api.getProfile(username);
      setProfile(res);
      setLoadingPosts(true);
      try {
        const page = await postsApi.listUserPosts(res.user.id, null, 20);
        setPosts(page.items);
        setNextCursor(page.nextCursor);
      } finally {
        setLoadingPosts(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
        setProfile(null);
      } else {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Não foi possível carregar o perfil.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [api, postsApi, username]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // Sincroniza edição do próprio perfil feita no ProfileModal
  useEffect(() => {
    if (!profile || !profile.relationship.isSelf || !currentUser) return;
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            user: {
              ...prev.user,
              displayName: currentUser.displayName,
              avatarUrl: currentUser.avatarUrl,
              bio: currentUser.bio ?? null,
            },
          }
        : prev,
    );
  }, [currentUser?.displayName, currentUser?.avatarUrl, currentUser?.bio]);

  // Evento em tempo real de atualização de conexão
  useEffect(() => {
    return socket.on<WsConnectionUpdatedEvent>(
      CONNECTION_WS_EVENTS.UPDATED,
      (evt) => {
        setProfile((prev) => {
          if (!prev || prev.user.id !== evt.peerUserId) return prev;
          const wasConnected = prev.relationship.connectionStatus === 'CONNECTED';
          const isNowConnected = evt.viewerStatus === 'CONNECTED';
          const delta =
            !wasConnected && isNowConnected
              ? 1
              : wasConnected && !isNowConnected
                ? -1
                : 0;
          return {
            ...prev,
            user: {
              ...prev.user,
              connectionsCount: Math.max(0, prev.user.connectionsCount + delta),
            },
            relationship: {
              ...prev.relationship,
              connectionStatus: evt.viewerStatus,
              connectionId: evt.connectionId,
              connectionSource: evt.source,
            },
          };
        });
      },
    );
  }, [socket]);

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

  const handleToggleFollow = async () => {
    if (!profile || followBusy || profile.relationship.isSelf) return;
    const currentlyFollowing = profile.relationship.isFollowing;
    setFollowBusy(true);
    setError(null);
    try {
      const res = currentlyFollowing
        ? await api.unfollowUser(profile.user.id)
        : await api.followUser(profile.user.id);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                followersCount: res.followersCount,
                followingCount: res.followingCount,
              },
              relationship: {
                ...prev.relationship,
                isFollowing: res.following,
              },
            }
          : prev,
      );
      if (typeof res.actorFollowingCount === 'number') {
        patchUser({ followingCount: res.actorFollowingCount });
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível atualizar o status de seguir.',
      );
    } finally {
      setFollowBusy(false);
    }
  };

  const handleRequestConnection = async () => {
    if (!profile || connectionBusy) return;
    setConnectionBusy(true);
    setError(null);
    try {
      const res = await api.requestConnection(profile.user.id);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              relationship: {
                ...prev.relationship,
                connectionStatus: res.connection.viewerStatus,
                connectionId: res.connection.id,
                connectionSource: res.connection.source,
              },
            }
          : prev,
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível enviar o pedido de conexão.',
      );
    } finally {
      setConnectionBusy(false);
    }
  };

  const handleAcceptConnection = async () => {
    if (!profile?.relationship.connectionId || connectionBusy) return;
    setConnectionBusy(true);
    setError(null);
    try {
      const res = await api.acceptConnection(profile.relationship.connectionId);
      const wasConnected = profile.relationship.connectionStatus === 'CONNECTED';
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                connectionsCount: wasConnected
                  ? prev.user.connectionsCount
                  : prev.user.connectionsCount + 1,
              },
              relationship: {
                ...prev.relationship,
                connectionStatus: res.connection.viewerStatus,
                connectionId: res.connection.id,
                connectionSource: res.connection.source,
              },
            }
          : prev,
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível aceitar o pedido de conexão.',
      );
    } finally {
      setConnectionBusy(false);
    }
  };

  const handleDeclineConnection = async () => {
    if (!profile?.relationship.connectionId || connectionBusy) return;
    setConnectionBusy(true);
    setError(null);
    try {
      const res = await api.declineConnection(profile.relationship.connectionId);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              relationship: {
                ...prev.relationship,
                connectionStatus: res.connection.viewerStatus,
                connectionId: res.connection.id,
                connectionSource: res.connection.source,
              },
            }
          : prev,
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível recusar o pedido de conexão.',
      );
    } finally {
      setConnectionBusy(false);
    }
  };

  const handleLoadStickers = useCallback(async (): Promise<StickerDto[]> => {
    if (stickersCache !== null) return stickersCache;
    if (typeof postsApi.listStickers !== 'function') {
      setStickersCache([]);
      return [];
    }
    try {
      const res = await postsApi.listStickers('all');
      setStickersCache(res.items);
      return res.items;
    } catch {
      setStickersCache([]);
      return [];
    }
  }, [postsApi, stickersCache]);

  const handleToggleLike = async (post: PostDto) => {
    if (likingMap[post.id]) return;
    setLikingMap((prev) => ({ ...prev, [post.id]: true }));
    try {
      const res = post.likedByMe
        ? await postsApi.unlikePost(post.id)
        : await postsApi.likePost(post.id);
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, likesCount: res.likesCount, likedByMe: res.likedByMe }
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
    try {
      await postsApi.deletePost(postId);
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
    if (!profile || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await postsApi.listUserPosts(profile.user.id, nextCursor, 20);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.items.filter((p) => !seen.has(p.id))];
      });
      setNextCursor(page.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  if (loading) {
    return (
      <div className="voxa-profile-page">
        <Spinner label="Carregando perfil..." />
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className="voxa-profile-page">
        <EmptyState
          icon={<IconUsers size={26} />}
          badge="Perfil"
          title="Usuário não encontrado"
          description="Não encontramos ninguém com esse @username no Zunir."
          action={
            <Button type="button" onClick={() => navigate('/feed')}>
              Voltar para o Feed
            </Button>
          }
        />
      </div>
    );
  }

  const { user: profileUser, relationship } = profile;
  const connStatus = relationship.connectionStatus;

  return (
    <div className="voxa-profile-page">
      <div className="voxa-profile-topbar">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            if (window.history.length > 1) {
              navigate(-1);
            } else {
              navigate('/feed');
            }
          }}
        >
          <IconArrowLeft size={15} />
          <span>Voltar</span>
        </Button>
      </div>

      {error ? (
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      ) : null}

      <section
        className="voxa-profile-hero voxa-glass-elevated"
        aria-label={`Perfil de ${profileUser.displayName}`}
      >
        <div className="voxa-profile-hero__top">
          <Avatar
            displayName={profileUser.displayName}
            avatarUrl={profileUser.avatarUrl}
            size={84}
            online={profileUser.online}
          />
          <div className="voxa-profile-hero__identity">
            <div className="voxa-profile-hero__name-row">
              <h1 className="voxa-profile-hero__name">
                {profileUser.displayName}
              </h1>
              {profileUser.online ? <Badge tone="success">Online</Badge> : null}
            </div>
            <p className="voxa-profile-hero__handle">@{profileUser.username}</p>
          </div>
        </div>

        {profileUser.bio ? (
          <p className="voxa-profile-hero__bio">{profileUser.bio}</p>
        ) : relationship.isSelf ? (
          <button
            type="button"
            className="voxa-profile-hero__add-bio"
            onClick={() => setEditModalOpen(true)}
          >
            Adicione uma bio para contar um pouco sobre você.
          </button>
        ) : null}

        <div className="voxa-profile-stats">
          <div className="voxa-profile-stat">
            <strong className="voxa-profile-stat__value voxa-tabular">
              {profileUser.followersCount}
            </strong>
            <span className="voxa-profile-stat__label">Seguidores</span>
          </div>
          <div className="voxa-profile-stat">
            <strong className="voxa-profile-stat__value voxa-tabular">
              {profileUser.followingCount}
            </strong>
            <span className="voxa-profile-stat__label">Seguindo</span>
          </div>
          <div className="voxa-profile-stat">
            <strong className="voxa-profile-stat__value voxa-tabular">
              {profileUser.connectionsCount}
            </strong>
            <span className="voxa-profile-stat__label">Conexões</span>
          </div>
        </div>

        {!relationship.isSelf && connStatus === 'PENDING_RECEIVED' ? (
          <div className="voxa-profile-pending-banner" role="status">
            <span>
              <strong>@{profileUser.username}</strong> enviou um pedido de conexão
              para você.
            </span>
          </div>
        ) : null}

        <div className="voxa-profile-actions">
          {relationship.isSelf ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditModalOpen(true)}
            >
              <IconEdit3 size={15} />
              <span>Editar perfil</span>
            </Button>
          ) : (
            <>
              <button
                type="button"
                className={`voxa-profile-follow-btn ${
                  relationship.isFollowing
                    ? 'voxa-profile-follow-btn--following'
                    : ''
                }`.trim()}
                onClick={() => {
                  void handleToggleFollow();
                }}
                disabled={followBusy}
                aria-pressed={relationship.isFollowing}
                title="Acompanhar posts no Feed"
              >
                {relationship.isFollowing ? (
                  <>
                    <IconUserCheck size={15} />
                    <span>Seguindo</span>
                  </>
                ) : (
                  <>
                    <IconUserPlus size={15} />
                    <span>Seguir</span>
                  </>
                )}
              </button>

              {connStatus === 'NONE' ? (
                <Button
                  type="button"
                  variant="primary"
                  disabled={connectionBusy}
                  onClick={() => {
                    void handleRequestConnection();
                  }}
                  title="Conexão bilateral para conversar livremente"
                >
                  <IconLink2 size={15} />
                  <span>Conectar</span>
                </Button>
              ) : connStatus === 'PENDING_SENT' ? (
                <span
                  className="voxa-profile-conn-pill voxa-profile-conn-pill--pending"
                  title="Aguardando resposta do pedido de conexão"
                >
                  <IconClock size={14} />
                  <span>Pedido enviado</span>
                </span>
              ) : connStatus === 'PENDING_RECEIVED' ? (
                <>
                  <button
                    type="button"
                    className="voxa-profile-accept-btn"
                    disabled={connectionBusy}
                    onClick={() => {
                      void handleAcceptConnection();
                    }}
                  >
                    <IconCheck size={15} />
                    <span>Aceitar conexão</span>
                  </button>
                  <button
                    type="button"
                    className="voxa-profile-decline-btn"
                    disabled={connectionBusy}
                    onClick={() => {
                      void handleDeclineConnection();
                    }}
                  >
                    <IconX size={15} />
                    <span>Recusar</span>
                  </button>
                </>
              ) : (
                <span
                  className="voxa-profile-conn-pill voxa-profile-conn-pill--connected"
                  title="Conexão bilateral ativa"
                >
                  <IconCheck size={14} />
                  <span>Conectados</span>
                </span>
              )}

              <button
                type="button"
                className="voxa-profile-dm-btn"
                onClick={() => navigate(`/dms?userId=${profileUser.id}`)}
              >
                <IconMessageCircle size={15} />
                <span>Mensagem</span>
              </button>
            </>
          )}
        </div>
      </section>

      <section className="voxa-profile-posts" aria-label="Publicações">
        <div className="voxa-profile-posts__head">
          <h2 className="voxa-profile-posts__title">Publicações</h2>
          <span className="voxa-profile-posts__count voxa-tabular">
            {posts.length}
          </span>
        </div>

        {loadingPosts && posts.length === 0 ? (
          <Spinner label="Carregando publicações..." />
        ) : posts.length === 0 ? (
          <div className="voxa-profile-posts__empty voxa-glass-reading">
            <p className="voxa-profile-posts__empty-text">
              {relationship.isSelf
                ? 'Você ainda não publicou nada no Feed.'
                : `@${profileUser.username} ainda não publicou no Feed.`}
            </p>
            {relationship.isSelf ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => navigate('/feed')}
              >
                Ir para o Feed
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="voxa-feed-list">
            {posts.map((post) => (
              <FeedPostCard
                key={post.id}
                post={post}
                api={postsApi}
                currentUserId={currentUser?.id}
                isLiking={Boolean(likingMap[post.id])}
                isConfirmingDelete={confirmDeleteId === post.id}
                isDeleting={deletingId === post.id}
                commentsOpen={Boolean(openCommentsMap[post.id])}
                hideFollowButton
                stickers={stickersCache}
                onToggleLike={(target) => {
                  void handleToggleLike(target);
                }}
                onRequestDelete={setConfirmDeleteId}
                onCancelDelete={() => setConfirmDeleteId(null)}
                onConfirmDelete={(id) => {
                  void handleConfirmDelete(id);
                }}
                onToggleComments={(id) =>
                  setOpenCommentsMap((prev) => ({ ...prev, [id]: !prev[id] }))
                }
                onCommentsCountChange={(postId, nextCount) => {
                  setPosts((prev) =>
                    prev.map((item) =>
                      item.id === postId
                        ? { ...item, commentsCount: nextCount }
                        : item,
                    ),
                  );
                }}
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
      </section>

      <ProfileModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
      />

      {lightbox ? (
        <div
          className="voxa-feed-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Visualizador de imagem do perfil"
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
