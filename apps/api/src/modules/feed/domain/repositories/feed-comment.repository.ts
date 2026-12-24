import type { FeedComment } from '../entities/feed-comment.entity';
import type { FeedCursor } from './post.repository';

export const FEED_COMMENT_REPOSITORY = Symbol('FEED_COMMENT_REPOSITORY');

export interface FeedCommentPage {
  items: FeedComment[];
  hasMore: boolean;
}

export interface FeedCommentRepository {
  listByPost(
    postId: string,
    cursor: FeedCursor | null,
    limit: number,
  ): Promise<FeedCommentPage>;
  findById(commentId: string): Promise<FeedComment | null>;
  createCommentSync(comment: FeedComment): number | null;
  deleteCommentSync(postId: string, commentId: string): number | null;
}
