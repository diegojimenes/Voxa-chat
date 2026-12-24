import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { FeedComment } from '../../../domain/entities/feed-comment.entity';
import type {
  FeedCommentPage,
  FeedCommentRepository,
} from '../../../domain/repositories/feed-comment.repository';
import type { FeedCursor } from '../../../domain/repositories/post.repository';

interface FeedCommentRow {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  sticker_id: string | null;
  sticker_url: string | null;
  sticker_media_key: string | null;
  sticker_label: string | null;
  created_at: string;
}

function mapRow(row: FeedCommentRow): FeedComment {
  return FeedComment.rehydrate({
    id: row.id,
    postId: row.post_id,
    authorId: row.author_id,
    content: row.content,
    sticker: row.sticker_url
      ? {
          stickerId: row.sticker_id,
          url: row.sticker_url,
          mediaKey: row.sticker_media_key,
          label: row.sticker_label,
        }
      : null,
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqliteFeedCommentRepository implements FeedCommentRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async listByPost(
    postId: string,
    cursor: FeedCursor | null,
    limit: number,
  ): Promise<FeedCommentPage> {
    const fetchLimit = limit + 1;
    const rows = (
      cursor
        ? this.sqlite
            .prepare(
              `SELECT * FROM feed_comments
               WHERE post_id = ?
                 AND (created_at > ? OR (created_at = ? AND id > ?))
               ORDER BY created_at ASC, id ASC
               LIMIT ?`,
            )
            .all(postId, cursor.createdAt, cursor.createdAt, cursor.id, fetchLimit)
        : this.sqlite
            .prepare(
              `SELECT * FROM feed_comments
               WHERE post_id = ?
               ORDER BY created_at ASC, id ASC
               LIMIT ?`,
            )
            .all(postId, fetchLimit)
    ) as unknown as FeedCommentRow[];

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: slice.map(mapRow),
      hasMore,
    };
  }

  async findById(commentId: string): Promise<FeedComment | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM feed_comments WHERE id = ? LIMIT 1')
      .get(commentId) as FeedCommentRow | undefined;
    return row ? mapRow(row) : null;
  }

  createCommentSync(comment: FeedComment): number | null {
    const existing = this.sqlite
      .prepare('SELECT comments_count FROM posts WHERE id = ? LIMIT 1')
      .get(comment.postId) as { comments_count: number } | undefined;
    if (!existing) {
      return null;
    }

    this.sqlite
      .prepare(
        `INSERT INTO feed_comments (
           id, post_id, author_id, content,
           sticker_id, sticker_url, sticker_media_key, sticker_label,
           created_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        comment.id,
        comment.postId,
        comment.authorId,
        comment.content,
        comment.sticker?.stickerId ?? null,
        comment.sticker?.url ?? null,
        comment.sticker?.mediaKey ?? null,
        comment.sticker?.label ?? null,
        comment.createdAt,
      );

    this.sqlite
      .prepare('UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?')
      .run(comment.postId);

    const updated = this.sqlite
      .prepare('SELECT comments_count FROM posts WHERE id = ? LIMIT 1')
      .get(comment.postId) as { comments_count: number };
    return Number(updated.comments_count);
  }

  deleteCommentSync(postId: string, commentId: string): number | null {
    const res = this.sqlite
      .prepare('DELETE FROM feed_comments WHERE id = ? AND post_id = ?')
      .run(commentId, postId);
    if (Number(res.changes) === 0) {
      return null;
    }

    this.sqlite
      .prepare('UPDATE posts SET comments_count = MAX(0, comments_count - 1) WHERE id = ?')
      .run(postId);

    const updated = this.sqlite
      .prepare('SELECT comments_count FROM posts WHERE id = ? LIMIT 1')
      .get(postId) as { comments_count: number } | undefined;
    return updated ? Number(updated.comments_count) : 0;
  }
}
