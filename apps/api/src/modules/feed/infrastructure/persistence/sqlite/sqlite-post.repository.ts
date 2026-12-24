import { Inject, Injectable } from '@nestjs/common';
import type { FeedScope, PostEmbedDto, PostEmbedProvider } from '@voxa/contracts';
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
  embed_provider: PostEmbedProvider | null;
  embed_url: string | null;
  embed_title: string | null;
  embed_description: string | null;
  embed_image_url: string | null;
  embed_site_name: string | null;
  embed_video_id: string | null;
  embed_iframe_url: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
}

interface FeedPostRow extends PostRow {
  liked_by_me: number;
}

function mapEmbed(row: PostRow): PostEmbedDto | null {
  if (!row.embed_provider || !row.embed_url) {
    return null;
  }
  return {
    provider: row.embed_provider,
    url: row.embed_url,
    title: row.embed_title ?? null,
    description: row.embed_description ?? null,
    imageUrl: row.embed_image_url ?? null,
    siteName: row.embed_site_name ?? null,
    videoId: row.embed_video_id ?? null,
    embedUrl: row.embed_iframe_url ?? null,
  };
}

function mapRow(row: PostRow): Post {
  return Post.rehydrate({
    id: row.id,
    authorId: row.author_id,
    content: row.content,
    mediaKey: row.media_key,
    embed: mapEmbed(row),
    likesCount: Number(row.likes_count),
    commentsCount: Number(row.comments_count ?? 0),
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqlitePostRepository implements PostRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async create(post: Post): Promise<void> {
    const embed = post.embed;
    this.sqlite
      .prepare(
        `INSERT INTO posts (
           id, author_id, content, media_key,
           embed_provider, embed_url, embed_title, embed_description,
           embed_image_url, embed_site_name, embed_video_id, embed_iframe_url,
           likes_count, comments_count, created_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        post.id,
        post.authorId,
        post.content,
        post.mediaKey,
        embed?.provider ?? null,
        embed?.url ?? null,
        embed?.title ?? null,
        embed?.description ?? null,
        embed?.imageUrl ?? null,
        embed?.siteName ?? null,
        embed?.videoId ?? null,
        embed?.embedUrl ?? null,
        post.likesCount,
        post.commentsCount,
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
    scope: FeedScope = 'following',
  ): Promise<FeedPostPage> {
    const fetchLimit = limit + 1;
    const whereClauses: string[] = [];
    const params: Array<string | number> = [viewerUserId];

    if (scope === 'following') {
      whereClauses.push(
        `(p.author_id = ? OR EXISTS (
            SELECT 1 FROM user_follows uf
            WHERE uf.follower_id = ? AND uf.following_id = p.author_id
          ))`,
      );
      params.push(viewerUserId, viewerUserId);
    }

    if (cursor) {
      whereClauses.push('(p.created_at < ? OR (p.created_at = ? AND p.id < ?))');
      params.push(cursor.createdAt, cursor.createdAt, cursor.id);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    params.push(fetchLimit);

    const rows = this.sqlite
      .prepare(
        `SELECT p.*,
                CASE WHEN pl.user_id IS NOT NULL THEN 1 ELSE 0 END AS liked_by_me
         FROM posts p
         LEFT JOIN post_likes pl ON pl.post_id = p.id AND pl.user_id = ?
         ${whereSql}
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`,
      )
      .all(...params) as unknown as FeedPostRow[];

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

  async listByAuthor(
    authorId: string,
    viewerUserId: string,
    cursor: FeedCursor | null,
    limit: number,
  ): Promise<FeedPostPage> {
    const fetchLimit = limit + 1;
    const whereClauses: string[] = ['p.author_id = ?'];
    const params: Array<string | number> = [viewerUserId, authorId];

    if (cursor) {
      whereClauses.push('(p.created_at < ? OR (p.created_at = ? AND p.id < ?))');
      params.push(cursor.createdAt, cursor.createdAt, cursor.id);
    }

    params.push(fetchLimit);

    const rows = this.sqlite
      .prepare(
        `SELECT p.*,
                CASE WHEN pl.user_id IS NOT NULL THEN 1 ELSE 0 END AS liked_by_me
         FROM posts p
         LEFT JOIN post_likes pl ON pl.post_id = p.id AND pl.user_id = ?
         WHERE ${whereClauses.join(' AND ')}
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`,
      )
      .all(...params) as unknown as FeedPostRow[];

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
