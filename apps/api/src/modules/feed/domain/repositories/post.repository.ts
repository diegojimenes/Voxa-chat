import type { FeedScope } from '@voxa/contracts';
import type { Post } from '../entities/post.entity';

export const POST_REPOSITORY = Symbol('POST_REPOSITORY');

export interface FeedCursor {
  createdAt: string;
  id: string;
}

export interface FeedPostRecord {
  post: Post;
  likedByMe: boolean;
}

export interface FeedPostPage {
  items: FeedPostRecord[];
  hasMore: boolean;
}

export interface PostRepository {
  create(post: Post): Promise<void>;
  findById(postId: string): Promise<Post | null>;
  listFeed(
    viewerUserId: string,
    cursor: FeedCursor | null,
    limit: number,
    scope: FeedScope,
  ): Promise<FeedPostPage>;
  listByAuthor(
    authorId: string,
    viewerUserId: string,
    cursor: FeedCursor | null,
    limit: number,
  ): Promise<FeedPostPage>;
  deletePostSync(postId: string): boolean;
  likePostSync(
    postId: string,
    userId: string,
    createdAt: string,
  ): number | null;
  unlikePostSync(postId: string, userId: string): number | null;
}
