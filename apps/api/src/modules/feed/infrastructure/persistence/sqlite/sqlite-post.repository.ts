import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { Post } from '../../../domain/entities/post.entity';
import type {
  FeedCursor,
  FeedPostPage,
  PostRepository,
} from '../../../domain/repositories/post.repository';

interface PostRow {
  id: string;
  author_id: string;
  content: string | null;
  media_key: string | null;
  likes_count: number;
  created_at: string;
}

interface FeedPostRow extends PostRow {
  liked_by_me: number;
}

function mapRow(row: PostRow): Post {
  return Post.rehydrate({
    id: row.id,
    authorId: row.author_id,
    content: row.content,
    mediaKey: row.media_key,
    likesCount: Number(row.likes_count),
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqlitePostRepository implements PostRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async create(post: Post): Promise<void> {
    this.sqlite
      .prepare(
        `INSERT INTO posts (id, author_id, content, media_key, likes_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        post.id,
        post.authorId,
        post.content,
        post.mediaKey,
        post.likesCount,
        post.createdAt,
      );
  }

  async findById(postId: string): Promise<Post | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM posts WHERE id = ? LIMIT 1')
      .get(postId) as PostRow | undefined;
    return row ? mapRow(row) : null;
  }

  async listFeed(
    viewerUserId: string,
    cursor: FeedCursor | null,
    limit: number,
  ): Promise<FeedPostPage> {
    const fetchLimit = limit + 1;
    const rows = (
      cursor
        ? this.sqlite
            .prepare(
              `SELECT p.*,
                      CASE WHEN pl.user_id IS NOT NULL THEN 1 ELSE 0 END AS liked_by_me
               FROM posts p
               LEFT JOIN post_likes pl ON pl.post_id = p.id AND pl.user_id = ?
               WHERE (p.created_at < ? OR (p.created_at = ? AND p.id < ?))
               ORDER BY p.created_at DESC, p.id DESC
               LIMIT ?`,
            )
            .all(
              viewerUserId,
              cursor.createdAt,
              cursor.createdAt,
              cursor.id,
              fetchLimit,
            )
        : this.sqlite
            .prepare(
              `SELECT p.*,
                      CASE WHEN pl.user_id IS NOT NULL THEN 1 ELSE 0 END AS liked_by_me
               FROM posts p
               LEFT JOIN post_likes pl ON pl.post_id = p.id AND pl.user_id = ?
               ORDER BY p.created_at DESC, p.id DESC
               LIMIT ?`,
            )
            .all(viewerUserId, fetchLimit)
    ) as unknown as FeedPostRow[];

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: slice.map((row) => ({
        post: mapRow(row),
        likedByMe: Number(row.liked_by_me) === 1,
      })),
      hasMore,
    };
  }

  deletePostSync(postId: string): boolean {
    const res = this.sqlite
      .prepare('DELETE FROM posts WHERE id = ?')
      .run(postId);
    return Number(res.changes) > 0;
  }

  likePostSync(
    postId: string,
    userId: string,
    createdAt: string,
  ): number | null {
    const existing = this.sqlite
      .prepare('SELECT likes_count FROM posts WHERE id = ? LIMIT 1')
      .get(postId) as { likes_count: number } | undefined;
    if (!existing) {
      return null;
    }

    const insertRes = this.sqlite
      .prepare(
        `INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at)
         VALUES (?, ?, ?)`,
      )
      .run(postId, userId, createdAt);

    if (Number(insertRes.changes) === 1) {
      this.sqlite
        .prepare('UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?')
        .run(postId);
    }

    const updated = this.sqlite
      .prepare('SELECT likes_count FROM posts WHERE id = ? LIMIT 1')
      .get(postId) as { likes_count: number };
    return Number(updated.likes_count);
  }

  unlikePostSync(postId: string, userId: string): number | null {
    const existing = this.sqlite
      .prepare('SELECT likes_count FROM posts WHERE id = ? LIMIT 1')
      .get(postId) as { likes_count: number } | undefined;
    if (!existing) {
      return null;
    }

    const deleteRes = this.sqlite
      .prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?')
      .run(postId, userId);

    if (Number(deleteRes.changes) === 1) {
      this.sqlite
        .prepare(
          'UPDATE posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?',
        )
        .run(postId);
    }

    const updated = this.sqlite
      .prepare('SELECT likes_count FROM posts WHERE id = ? LIMIT 1')
      .get(postId) as { likes_count: number };
    return Number(updated.likes_count);
  }
}
