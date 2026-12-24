import { FEED_COMMENT_MAX_LENGTH } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';

export interface FeedCommentStickerSnapshot {
  stickerId: string | null;
  url: string;
  mediaKey: string | null;
  label: string | null;
}

export interface FeedCommentProps {
  id: string;
  postId: string;
  authorId: string;
  content: string;
  sticker: FeedCommentStickerSnapshot | null;
  createdAt: string;
}

export interface CreateFeedCommentInput {
  id: string;
  postId: string;
  authorId: string;
  content?: string | null;
  sticker?: FeedCommentStickerSnapshot | null;
  nowIso: string;
}

export class FeedComment {
  private readonly props: FeedCommentProps;

  private constructor(props: FeedCommentProps) {
    this.props = props;
  }

  static create(input: CreateFeedCommentInput): FeedComment {
    const content = typeof input.content === 'string' ? input.content.trim() : '';
    const sticker = input.sticker ?? null;

    if (content.length === 0 && !sticker) {
      throw new DomainError(
        'EMPTY_COMMENT',
        'O comentário precisa ter texto, emoji ou figurinha.',
      );
    }

    if (content.length > FEED_COMMENT_MAX_LENGTH) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `O comentário deve ter no máximo ${FEED_COMMENT_MAX_LENGTH} caracteres.`,
      );
    }

    return new FeedComment({
      id: input.id,
      postId: input.postId,
      authorId: input.authorId,
      content,
      sticker,
      createdAt: input.nowIso,
    });
  }

  static rehydrate(props: FeedCommentProps): FeedComment {
    return new FeedComment(props);
  }

  canBeDeletedBy(userId: string, postAuthorId: string): boolean {
    return this.props.authorId === userId || postAuthorId === userId;
  }

  get id(): string {
    return this.props.id;
  }

  get postId(): string {
    return this.props.postId;
  }

  get authorId(): string {
    return this.props.authorId;
  }

  get content(): string {
    return this.props.content;
  }

  get sticker(): FeedCommentStickerSnapshot | null {
    return this.props.sticker;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }
}
