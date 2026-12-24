import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { User } from '../../../domain/entities/user.entity';
import type { UserFollowSummary } from '../../../domain/ports/user-follow-reader.port';
import type {
  UserFollowCounts,
  UserFollowRepository,
} from '../../../domain/repositories/user-follow.repository';

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  email: string;
  password_hash: string;
  avatar_url: string | null;
  bio?: string | null;
  created_at: string;
  updated_at: string;
}

function mapUserRow(row: UserRow): User {
  return User.rehydrate({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    passwordHash: row.password_hash,
    avatarUrl: row.avatar_url,
    bio: row.bio ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

@Injectable()
export class SqliteUserFollowRepository implements UserFollowRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async follow(
    followerId: string,
    followingId: string,
    createdAt: string,
  ): Promise<void> {
    this.sqlite
      .prepare(
        `INSERT OR IGNORE INTO user_follows (follower_id, following_id, created_at)
         VALUES (?, ?, ?)`,
      )
      .run(followerId, followingId, createdAt);
  }

  async unfollow(followerId: string, followingId: string): Promise<void> {
    this.sqlite
      .prepare(
        `DELETE FROM user_follows WHERE follower_id = ? AND following_id = ?`,
      )
      .run(followerId, followingId);
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const row = this.sqlite
      .prepare(
        `SELECT 1 AS found FROM user_follows WHERE follower_id = ? AND following_id = ? LIMIT 1`,
      )
      .get(followerId, followingId);
    return Boolean(row);
  }

  async getCounts(userId: string): Promise<UserFollowCounts> {
    const followers = this.sqlite
      .prepare(`SELECT COUNT(*) AS count FROM user_follows WHERE following_id = ?`)
      .get(userId) as { count: number } | undefined;
    const following = this.sqlite
      .prepare(`SELECT COUNT(*) AS count FROM user_follows WHERE follower_id = ?`)
      .get(userId) as { count: number } | undefined;
    return {
      followersCount: Number(followers?.count ?? 0),
      followingCount: Number(following?.count ?? 0),
    };
  }

  async getSummariesForUsers(
    viewerUserId: string,
    userIds: string[],
  ): Promise<Map<string, UserFollowSummary>> {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    const result = new Map<string, UserFollowSummary>();
    if (uniqueIds.length === 0) {
      return result;
    }

    for (const id of uniqueIds) {
      result.set(id, {
        followersCount: 0,
        followingCount: 0,
        isFollowing: false,
      });
    }

    const placeholders = uniqueIds.map(() => '?').join(', ');

    const followerRows = this.sqlite
      .prepare(
        `SELECT following_id AS user_id, COUNT(*) AS count
         FROM user_follows
         WHERE following_id IN (${placeholders})
         GROUP BY following_id`,
      )
      .all(...uniqueIds) as Array<{ user_id: string; count: number }>;

    for (const row of followerRows) {
      const entry = result.get(row.user_id);
      if (entry) {
        entry.followersCount = Number(row.count);
      }
    }

    const followingRows = this.sqlite
      .prepare(
        `SELECT follower_id AS user_id, COUNT(*) AS count
         FROM user_follows
         WHERE follower_id IN (${placeholders})
         GROUP BY follower_id`,
      )
      .all(...uniqueIds) as Array<{ user_id: string; count: number }>;

    for (const row of followingRows) {
      const entry = result.get(row.user_id);
      if (entry) {
        entry.followingCount = Number(row.count);
      }
    }

    const viewerRows = this.sqlite
      .prepare(
        `SELECT following_id AS user_id
         FROM user_follows
         WHERE follower_id = ? AND following_id IN (${placeholders})`,
      )
      .all(viewerUserId, ...uniqueIds) as Array<{ user_id: string }>;

    for (const row of viewerRows) {
      const entry = result.get(row.user_id);
      if (entry) {
        entry.isFollowing = true;
      }
    }

    return result;
  }

  async listSuggestions(viewerUserId: string, limit: number): Promise<User[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT u.*,
                CASE WHEN vf.follower_id IS NOT NULL THEN 1 ELSE 0 END AS already_following,
                (SELECT COUNT(*) FROM user_follows f WHERE f.following_id = u.id) AS followers_cnt
         FROM users u
         LEFT JOIN user_follows vf
           ON vf.follower_id = ? AND vf.following_id = u.id
         WHERE u.id != ?
         ORDER BY already_following ASC, followers_cnt DESC, u.created_at DESC
         LIMIT ?`,
      )
      .all(viewerUserId, viewerUserId, limit) as unknown as UserRow[];

    return rows.map(mapUserRow);
  }
}
