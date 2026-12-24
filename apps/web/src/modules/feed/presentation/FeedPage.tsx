import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ALLOWED_MEDIA_MIME_TYPES,
  FEED_POST_MAX_LENGTH,
  MAX_MEDIA_SIZE_BYTES,
  type PostDto,
} from '@voxa/contracts';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorBanner,
  IconCompass,
  IconHeart,
  IconImage,
  IconTrash2,
  IconX,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { feedApi, type FeedApi } from '../infrastructure/feed.api';
import './feed.css';

export interface FeedPageProps {
  api?: FeedApi;
}

function formatPostDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function FeedPage({ api = feedApi }: FeedPageProps) {
  const { user: currentUser } = useAuth();
  const [posts, setPosts] = useState<PostDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [likingMap, setLikingMap] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listPosts(null, 20)
      .then((page) => {
        if (cancelled) return;
        setPosts(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const clearSelectedFile = useCallback(() => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      clearSelectedFile();
      return;
    }

    if (
      !ALLOWED_MEDIA_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_MEDIA_MIME_TYPES)[number],
      )
    ) {
      setError('Formato não suportado. Escolha uma imagem JPG, PNG ou WebP.');
      clearSelectedFile();
      return;
    }

    if (file.size === 0) {
      setError('O arquivo selecionado está vazio.');
      clearSelectedFile();
      return;
    }

    if (file.size > MAX_MEDIA_SIZE_BYTES) {
      setError('A imagem ultrapassa o limite máximo de 5 MB.');
      clearSelectedFile();
      return;
    }

    setSelectedFile(file);
  };

  const handlePublish = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmed = content.trim();
    if (!trimmed && !selectedFile) {
      setError('Escreva um texto ou anexe uma imagem para publicar.');
      return;
    }

    if (trimmed.length > FEED_POST_MAX_LENGTH) {
      setError(
        `O texto do post deve ter no máximo ${FEED_POST_MAX_LENGTH} caracteres.`,
      );
      return;
    }

    setPublishing(true);
    try {
      let mediaKey: string | undefined;
      if (selectedFile) {
        const uploaded = await api.uploadMedia(selectedFile);
        mediaKey = uploaded.mediaKey;
      }

      const res = await api.createPost({
        ...(trimmed ? { content: trimmed } : {}),
        ...(mediaKey ? { mediaKey } : {}),
      });

      setPosts((prev) => [res.post, ...prev]);
      setContent('');
      clearSelectedFile();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível publicar no feed.',
      );
    } finally {
      setPublishing(false);
    }
  };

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
      const page = await api.listPosts(nextCursor, 20);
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

  return (
    <div className="voxa-feed-page">
      <header className="voxa-feed-header">
        <h1 className="voxa-feed-header__title" aria-label="Feed da Comunidade">
          Feed
        </h1>
        <p className="voxa-feed-header__subtitle">
          Novidades rápidas da comunidade.
        </p>
      </header>

      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

      <form
        className="voxa-feed-composer voxa-glass-elevated"
        onSubmit={handlePublish}
      >
        <div className="voxa-feed-composer__row">
          {currentUser ? (
            <Avatar
              displayName={currentUser.displayName}
              avatarUrl={currentUser.avatarUrl}
              size={38}
            />
          ) : null}
          <textarea
            className="voxa-feed-textarea"
            aria-label="Novo post no feed"
            placeholder="Compartilhe uma novidade com a comunidade..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={FEED_POST_MAX_LENGTH}
            disabled={publishing}
          />
        </div>

        {previewUrl ? (
          <div className="voxa-feed-preview">
            <img
              className="voxa-feed-preview__img"
              src={previewUrl}
              alt="Prévia da imagem selecionada"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={clearSelectedFile}
              disabled={publishing}
            >
              <IconX size={14} />
              <span>Remover imagem</span>
            </Button>
          </div>
        ) : null}

        <div className="voxa-feed-composer__footer">
          <div className="voxa-feed-upload-group">
            <label htmlFor="feed-image-upload" className="voxa-feed-upload-btn">
              <IconImage size={16} />
              <span>Adicionar imagem</span>
              <input
                ref={fileInputRef}
                id="feed-image-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="voxa-sr-only"
                onChange={handleFileChange}
                disabled={publishing}
              />
            </label>
            <span className="voxa-feed-upload-hint">
              JPG, PNG ou WebP até 5 MB
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              className={`voxa-feed-counter voxa-tabular ${
                content.length >= 850 ? 'voxa-feed-counter--warn' : ''
              }`.trim()}
            >
              {content.length}/{FEED_POST_MAX_LENGTH}
            </span>
            <Button type="submit" disabled={publishing}>
              {publishing ? 'Publicando...' : 'Publicar'}
            </Button>
          </div>
        </div>
      </form>

      {loading ? (
        <Spinner label="Carregando feed..." />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={<IconCompass size={26} />}
          title="Nenhum post publicado ainda"
          description="Seja a primeira pessoa a compartilhar uma novidade com a comunidade."
        />
      ) : (
        posts.map((post) => {
          const isOwner = currentUser?.id === post.author.id;
          const liking = Boolean(likingMap[post.id]);
          const awaitingConfirm = confirmDeleteId === post.id;

          return (
            <article key={post.id} className="voxa-post-card voxa-glass-reading">
              <div className="voxa-post-card__head">
                <div className="voxa-post-card__author">
                  <Avatar
                    displayName={post.author.displayName}
                    avatarUrl={post.author.avatarUrl}
                    size={40}
                  />
                  <div>
                    <div className="voxa-post-card__author-name">
                      {post.author.displayName}
                    </div>
                    <div className="voxa-post-card__meta voxa-tabular">
                      @{post.author.username} · {formatPostDate(post.createdAt)}
                    </div>
                  </div>
                </div>

                {isOwner ? (
                  awaitingConfirm ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void handleConfirmDelete(post.id)}
                        disabled={deletingId === post.id}
                      >
                        {deletingId === post.id ? 'Excluindo...' : 'Confirmar exclusão'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={deletingId === post.id}
                      >
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(post.id)}
                      aria-label="Excluir"
                    >
                      <IconTrash2 size={15} />
                      <span>Excluir</span>
                    </Button>
                  )
                ) : null}
              </div>

              {post.content ? (
                <p className="voxa-post-card__content">{post.content}</p>
              ) : null}

              {post.imageUrl ? (
                <img
                  className="voxa-post-card__img"
                  src={post.imageUrl}
                  alt={`Imagem do post de ${post.author.displayName}`}
                />
              ) : null}

              <div className="voxa-post-card__actions">
                <button
                  type="button"
                  className={`voxa-like-btn ${
                    post.likedByMe ? 'voxa-like-btn--liked' : ''
                  }`.trim()}
                  onClick={() => void handleToggleLike(post)}
                  disabled={liking}
                  aria-pressed={post.likedByMe}
                >
                  <IconHeart
                    size={16}
                    filled={post.likedByMe}
                    className="voxa-like-btn__icon"
                  />
                  <span className="voxa-tabular">
                    {post.likedByMe ? 'Curtido' : 'Curtir'} ({post.likesCount})
                  </span>
                </button>
              </div>
            </article>
          );
        })
      )}

      {nextCursor ? (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Button
            variant="secondary"
            onClick={handleLoadMore}
            disabled={loadingMore}
          >
            {loadingMore ? 'Carregando...' : 'Carregar mais'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
