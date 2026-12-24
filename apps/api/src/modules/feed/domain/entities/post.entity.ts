import type { PostEmbedDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';

export const FEED_POST_MAX_LENGTH = 1000;

export interface PostProps {
  id: string;
  authorId: string;
  content: string | null;
  mediaKey: string | null;
  embed: PostEmbedDto | null;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

export interface CreatePostInput {
  id: string;
  authorId: string;
  content?: string | null;
  mediaKey?: string | null;
  embed?: PostEmbedDto | null;
  nowIso: string;
}

export class Post {
  private readonly props: PostProps;

  private constructor(props: PostProps) {
    this.props = props;
  }

  static create(input: CreatePostInput): Post {
    const rawContent =
      typeof input.content === 'string' ? input.content.trim() : '';
    const content = rawContent.length > 0 ? rawContent : null;

    const rawMediaKey =
      typeof input.mediaKey === 'string' ? input.mediaKey.trim() : '';
    const mediaKey = rawMediaKey.length > 0 ? rawMediaKey : null;

    const embed = input.embed ?? null;

    if (!content && !mediaKey && !embed) {
      throw new DomainError(
        'EMPTY_POST',
        'O post precisa ter texto, imagem ou link.',
      );
    }

    if (content && content.length > FEED_POST_MAX_LENGTH) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `O texto do post deve ter no maximo ${FEED_POST_MAX_LENGTH} caracteres.`,
      );
    }

    return new Post({
      id: input.id,
      authorId: input.authorId,
      content,
      mediaKey,
      embed,
      likesCount: 0,
      commentsCount: 0,
      createdAt: input.nowIso,
    });
  }

  static rehydrate(props: PostProps): Post {
    return new Post(props);
  }

  get id(): string {
    return this.props.id;
  }

  get authorId(): string {
    return this.props.authorId;
  }

  get content(): string | null {
    return this.props.content;
  }

  get mediaKey(): string | null {
    return this.props.mediaKey;
  }

  get embed(): PostEmbedDto | null {
    return this.props.embed;
  }

  get likesCount(): number {
    return this.props.likesCount;
  }

  get commentsCount(): number {
    return this.props.commentsCount;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }
}
