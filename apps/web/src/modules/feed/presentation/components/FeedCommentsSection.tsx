import { resolveServerAssetUrl } from '../../../../shared/infrastructure/http/server-url';
import { FEED_COMMENT_MAX_LENGTH } from '@voxa/contracts';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../../shared/infrastructure/http/api-client';
import {
  Avatar,
  Button,
  IconSend,
  IconSmile,
  IconSticker,
  IconTrash2,
} from '../../../../shared/ui';
import type { FeedCommentDto, StickerDto } from '../../domain/feed.types';
import type { FeedApi } from '../../infrastructure/feed.api';

const QUICK_EMOJIS = [
  '❤️',
  '😂',
  '🔥',
  '👏',
  '😍',
  '🎉',
  '😮',
  '🙌',
  '💯',
  '🫶',
  '😎',
  '🤯',
] as const;

function isEmojiOnlyShort(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 16) return false;
  return /^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u200d\ufe0f\s]{1,12}$/u.test(
    trimmed,
  );
}

function formatRelativeTime(iso: string): string {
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

export interface FeedCommentsSectionProps {
  postId: string;
  postAuthorId: string;
  commentsCount: number;
  api: FeedApi;
  currentUserId?: string;
  composerOpen: boolean;
  onCommentsCountChange: (postId: string, nextCount: number) => void;
  stickers: StickerDto[] | null;
  onLoadStickers: () => Promise<StickerDto[]>;
}

export function FeedCommentsSection({
  postId,
  postAuthorId,
  commentsCount,
  api,
  currentUserId,
  composerOpen,
  onCommentsCountChange,
  stickers,
  onLoadStickers,
}: FeedCommentsSectionProps) {
  const [comments, setComments] = useState<FeedCommentDto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expandedAll, setExpandedAll] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);
  const stickerBtnRef = useRef<HTMLButtonElement | null>(null);
  const pickerWrapRef = useRef<HTMLDivElement | null>(null);

  const loadComments = useCallback(async () => {
    if (typeof api.listComments !== 'function') return;
    setLoading(true);
    try {
      const page = await api.listComments(postId, null, 20);
      setComments(page.items);
      setLoaded(true);
    } catch {
      // Falha silenciosa em carregamento inicial
    } finally {
      setLoading(false);
    }
  }, [api, postId]);

  useEffect(() => {
    if ((composerOpen || commentsCount > 0) && !loaded && !loading) {
      void loadComments();
    }
  }, [composerOpen, commentsCount, loaded, loading, loadComments]);

  useEffect(() => {
    if (composerOpen) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [composerOpen]);

  useEffect(() => {
    if (!emojiOpen && !stickerOpen) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (stickerOpen) {
        setStickerOpen(false);
        stickerBtnRef.current?.focus();
      } else if (emojiOpen) {
        setEmojiOpen(false);
        emojiBtnRef.current?.focus();
      }
    };

    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (pickerWrapRef.current?.contains(target)) return;
      setEmojiOpen(false);
      setStickerOpen(false);
    };

    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, [emojiOpen, stickerOpen]);

  const submitComment = async (payload: { content?: string; stickerId?: string }) => {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await api.createComment(postId, payload);
      setComments((prev) => [...prev, res.comment]);
      setLoaded(true);
      onCommentsCountChange(postId, res.commentsCount);
      if (payload.content && !payload.stickerId) {
        setText('');
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível enviar o comentário.',
      );
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (trimmed.length > FEED_COMMENT_MAX_LENGTH) {
      setError(`O comentário deve ter no máximo ${FEED_COMMENT_MAX_LENGTH} caracteres.`);
      return;
    }
    void submitComment({ content: trimmed });
  };

  const handleEmojiClick = (emoji: string) => {
    setEmojiOpen(false);
    if (!text.trim()) {
      void submitComment({ content: emoji });
      return;
    }
    const next = `${text}${emoji}`;
    if (next.length <= FEED_COMMENT_MAX_LENGTH) {
      setText(next);
    }
    inputRef.current?.focus();
  };

  const handleOpenStickerPicker = async () => {
    setEmojiOpen(false);
    const next = !stickerOpen;
    setStickerOpen(next);
    if (next && stickers === null) {
      await onLoadStickers();
    }
  };

  const handleStickerClick = (sticker: StickerDto) => {
    setStickerOpen(false);
    void submitComment({ stickerId: sticker.id });
  };

  const handleDeleteComment = async (commentId: string) => {
    setDeletingId(commentId);
    setError(null);
    try {
      const res = await api.deleteComment(postId, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setConfirmDeleteId(null);
      onCommentsCountChange(postId, res.commentsCount);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível excluir o comentário.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  const visibleComments = expandedAll
    ? comments
    : comments.slice(Math.max(0, comments.length - 2));

  if (!composerOpen && commentsCount === 0 && comments.length === 0) {
    return null;
  }

  const counterTone =
    text.length >= FEED_COMMENT_MAX_LENGTH
      ? 'danger'
      : text.length >= 270
        ? 'warn'
        : 'muted';

  return (
    <div className="voxa-comments-section">
      {commentsCount > 2 && !expandedAll ? (
        <button
          type="button"
          className="voxa-comments-toggle"
          onClick={() => setExpandedAll(true)}
        >
          Ver todos os {commentsCount} comentários
        </button>
      ) : expandedAll && comments.length > 2 ? (
        <button
          type="button"
          className="voxa-comments-toggle"
          onClick={() => setExpandedAll(false)}
        >
          Ocultar comentários
        </button>
      ) : null}

      {loading && comments.length === 0 ? (
        <p className="voxa-comments-loading">Carregando comentários…</p>
      ) : null}

      {visibleComments.length > 0 ? (
        <div className="voxa-comments-list">
          {visibleComments.map((comment) => {
            const canDelete =
              Boolean(currentUserId) &&
              (currentUserId === comment.author.id ||
                currentUserId === postAuthorId);
            const emojiOnly =
              !comment.sticker && isEmojiOnlyShort(comment.content);

            return (
              <div key={comment.id} className="voxa-comment-item">
                <Link
                  to={`/u/${comment.author.username}`}
                  className="voxa-comment-item__avatar-link"
                  aria-label={`Ver perfil de ${comment.author.displayName}`}
                >
                  <Avatar
                    displayName={comment.author.displayName}
                    avatarUrl={comment.author.avatarUrl}
                    size={28}
                  />
                </Link>
                <div className="voxa-comment-item__body">
                  <div className="voxa-comment-item__head">
                    <Link
                      to={`/u/${comment.author.username}`}
                      className="voxa-comment-item__author-link"
                    >
                      <span className="voxa-comment-item__author">
                        {comment.author.displayName}
                      </span>
                      <span className="voxa-comment-item__handle">
                        @{comment.author.username}
                      </span>
                    </Link>
                    <span className="voxa-comment-item__time">
                      {formatRelativeTime(comment.createdAt)}
                    </span>
                  </div>

                  {comment.sticker ? (
                    <img
                      src={resolveServerAssetUrl(comment.sticker.url)}
                      alt={comment.sticker.label || 'Figurinha'}
                      title={comment.sticker.label || 'Figurinha'}
                      className="voxa-comment-sticker"
                      referrerPolicy="no-referrer"
                    />
                  ) : null}

                  {comment.content ? (
                    <p
                      className={`voxa-comment-item__text ${
                        emojiOnly ? 'voxa-comment-item__text--emoji-only' : ''
                      }`.trim()}
                    >
                      {comment.content}
                    </p>
                  ) : null}

                  {confirmDeleteId === comment.id ? (
                    <div className="voxa-comment-confirm">
                      <span>Excluir?</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deletingId === comment.id}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Não
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={deletingId === comment.id}
                        onClick={() => {
                          void handleDeleteComment(comment.id);
                        }}
                      >
                        Sim
                      </Button>
                    </div>
                  ) : null}
                </div>

                {canDelete && confirmDeleteId !== comment.id ? (
                  <button
                    type="button"
                    className="voxa-comment-item__delete"
                    onClick={() => setConfirmDeleteId(comment.id)}
                    aria-label="Excluir comentário"
                    title="Excluir comentário"
                  >
                    <IconTrash2 size={13} />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {composerOpen ? (
        <div className="voxa-comment-composer-wrap" ref={pickerWrapRef}>
          {emojiOpen ? (
            <div
              className="voxa-comment-emoji-bar voxa-glass-floating"
              role="dialog"
              aria-label="Emojis rápidos"
            >
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="voxa-comment-emoji-btn"
                  onClick={() => handleEmojiClick(emoji)}
                  aria-label={`Enviar emoji ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}

          {stickerOpen ? (
            <div
              className="voxa-comment-sticker-picker voxa-glass-floating"
              role="dialog"
              aria-label="Escolher figurinha"
            >
              <div className="voxa-comment-sticker-picker__head">
                <span>Figurinhas</span>
              </div>
              {stickers && stickers.length > 0 ? (
                <div className="voxa-comment-sticker-picker__grid">
                  {stickers.map((sticker) => (
                    <button
                      key={sticker.id}
                      type="button"
                      className="voxa-comment-sticker-picker__item"
                      onClick={() => handleStickerClick(sticker)}
                      aria-label={`Enviar figurinha ${sticker.label}`}
                      title={sticker.label}
                    >
                      <img
                        src={resolveServerAssetUrl(sticker.url)}
                        alt={sticker.label}
                        className="voxa-comment-sticker-picker__img"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="voxa-comment-sticker-picker__empty">
                  Nenhuma figurinha disponível.
                </p>
              )}
            </div>
          ) : null}

          {error ? (
            <p className="voxa-comment-error" role="status">
              {error}
            </p>
          ) : null}

          <form className="voxa-comment-composer" onSubmit={handleFormSubmit}>
            <input
              ref={inputRef}
              type="text"
              className="voxa-comment-composer__input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={FEED_COMMENT_MAX_LENGTH}
              placeholder="Adicionar um comentário..."
              aria-label="Escrever comentário"
              disabled={sending}
            />

            {text.length >= 220 ? (
              <span
                className={`voxa-comment-composer__counter voxa-tabular voxa-comment-composer__counter--${counterTone}`}
              >
                {text.length}/{FEED_COMMENT_MAX_LENGTH}
              </span>
            ) : null}

            <button
              ref={emojiBtnRef}
              type="button"
              className="voxa-comment-composer__icon-btn"
              onClick={() => {
                setStickerOpen(false);
                setEmojiOpen((prev) => !prev);
              }}
              aria-label="Inserir emoji"
              title="Inserir emoji"
              disabled={sending}
            >
              <IconSmile size={17} />
            </button>

            <button
              ref={stickerBtnRef}
              type="button"
              className="voxa-comment-composer__icon-btn"
              onClick={() => {
                void handleOpenStickerPicker();
              }}
              aria-label="Enviar figurinha"
              title="Enviar figurinha"
              disabled={sending}
            >
              <IconSticker size={17} />
            </button>

            <button
              type="submit"
              className="voxa-comment-composer__send"
              disabled={sending || !text.trim()}
              aria-label="Enviar comentário"
              title="Enviar comentário"
            >
              <IconSend size={15} />
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
