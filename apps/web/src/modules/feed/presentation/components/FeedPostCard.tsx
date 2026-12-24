import { Link } from 'react-router-dom';
import {
  Avatar,
  Badge,
  Button,
  IconHeart,
  IconMessageCircle,
  IconTrash2,
  IconUserCheck,
  IconUserPlus,
} from '../../../../shared/ui';
import type { PostDto, StickerDto } from '../../domain/feed.types';
import type { FeedApi } from '../../infrastructure/feed.api';
import { FeedCommentsSection } from './FeedCommentsSection';
import { FeedEmbedCard } from './FeedEmbedCard';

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

export interface FeedPostCardProps {
  post: PostDto;
  api: FeedApi;
  currentUserId?: string;
  isLiking: boolean;
  isConfirmingDelete: boolean;
  isDeleting: boolean;
  commentsOpen: boolean;
  isFollowingAuthor?: boolean;
  isFollowBusy?: boolean;
  hideFollowButton?: boolean;
  stickers: StickerDto[] | null;
  onToggleLike: (post: PostDto) => void;
  onRequestDelete: (postId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (postId: string) => void;
  onToggleFollow?: (userId: string, currentlyFollowing: boolean) => void;
  onToggleComments: (postId: string) => void;
  onCommentsCountChange: (postId: string, nextCount: number) => void;
  onLoadStickers: () => Promise<StickerDto[]>;
  onOpenLightbox: (url: string, caption: string | null) => void;
}

export function FeedPostCard({
  post,
  api,
  currentUserId,
  isLiking,
  isConfirmingDelete,
  isDeleting,
  commentsOpen,
  isFollowingAuthor = false,
  isFollowBusy = false,
  hideFollowButton = false,
  stickers,
  onToggleLike,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onToggleFollow,
  onToggleComments,
  onCommentsCountChange,
  onLoadStickers,
  onOpenLightbox,
}: FeedPostCardProps) {
  const isOwn = currentUserId === post.author.id;
  const hasRichMedia = Boolean(post.imageUrl || post.embed);
  const commentsCount = post.commentsCount ?? 0;

  return (
    <article className="voxa-post-card voxa-glass-reading">
      <header className="voxa-post-card__head">
        <div className="voxa-post-card__author">
          <Link
            to={`/u/${post.author.username}`}
            className="voxa-post-card__author-avatar-link"
            aria-label={`Ver perfil de ${post.author.displayName}`}
          >
            <Avatar
              displayName={post.author.displayName}
              avatarUrl={post.author.avatarUrl}
              size={38}
              online={post.author.online}
            />
          </Link>
          <div className="voxa-post-card__author-meta">
            <div className="voxa-post-card__author-row">
              <Link
                to={`/u/${post.author.username}`}
                className="voxa-post-card__author-link"
              >
                <span className="voxa-post-card__name">
                  {post.author.displayName}
                </span>
                <span className="voxa-post-card__handle">
                  @{post.author.username}
                </span>
              </Link>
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
            isConfirmingDelete ? (
              <div className="voxa-post-confirm">
                <span className="voxa-post-confirm__label">
                  Excluir este post?
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={onCancelDelete}
                  disabled={isDeleting}
                >
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => onConfirmDelete(post.id)}
                  disabled={isDeleting}
                >
                  {isDeleting ? 'Excluindo...' : 'Confirmar exclusão'}
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                aria-label="Excluir"
                onClick={() => onRequestDelete(post.id)}
              >
                <IconTrash2 size={14} />
                <span>Excluir</span>
              </Button>
            )
          ) : !hideFollowButton && onToggleFollow ? (
            <button
              type="button"
              className={`voxa-post-follow-btn ${
                isFollowingAuthor ? 'voxa-post-follow-btn--following' : ''
              }`.trim()}
              disabled={isFollowBusy}
              aria-pressed={isFollowingAuthor}
              aria-label={
                isFollowingAuthor
                  ? `Seguindo ${post.author.displayName}`
                  : `Seguir ${post.author.displayName}`
              }
              onClick={() => onToggleFollow(post.author.id, isFollowingAuthor)}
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
          ) : null}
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
          onOpenLightbox={onOpenLightbox}
        />
      ) : null}

      <div className="voxa-post-card__actions">
        <button
          type="button"
          className={`voxa-like-btn ${
            post.likedByMe ? 'voxa-like-btn--active' : ''
          }`.trim()}
          onClick={() => onToggleLike(post)}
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
          onClick={() => onToggleComments(post.id)}
          aria-expanded={commentsOpen}
          aria-label={`Comentários (${commentsCount})`}
        >
          <IconMessageCircle size={17} />
          <span className="voxa-tabular">{commentsCount}</span>
        </button>
      </div>

      {hasRichMedia && post.content ? (
        <p className="voxa-post-card__caption">
          <Link
            to={`/u/${post.author.username}`}
            className="voxa-post-card__caption-link"
          >
            <strong className="voxa-post-card__caption-author">
              {post.author.displayName}
            </strong>
          </Link>{' '}
          <span>{post.content}</span>
        </p>
      ) : null}

      <FeedCommentsSection
        postId={post.id}
        postAuthorId={post.author.id}
        commentsCount={commentsCount}
        api={api}
        currentUserId={currentUserId}
        composerOpen={commentsOpen}
        onCommentsCountChange={onCommentsCountChange}
        stickers={stickers}
        onLoadStickers={onLoadStickers}
      />
    </article>
  );
}
