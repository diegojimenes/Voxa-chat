import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../../../shared/domain/errors/domain.error';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { User } from '../../../domain/entities/user.entity';
import type { UserRepository } from '../../../domain/repositories/user.repository';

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

function mapRowToUser(row: UserRow): User {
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
export class SqliteUserRepository implements UserRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async findById(id: string): Promise<User | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(id) as UserRow | undefined;
    return row ? mapRowToUser(row) : null;
  }

  async findByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) {
      return [];
    }
    const placeholders = ids.map(() => '?').join(', ');
    const rows = this.sqlite
      .prepare(`SELECT * FROM users WHERE id IN (${placeholders})`)
      .all(...ids) as unknown as UserRow[];
    return rows.map(mapRowToUser);
  }

  async findByUsername(username: string): Promise<User | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM users WHERE username = ? LIMIT 1')
      .get(username.toLowerCase()) as UserRow | undefined;
    return row ? mapRowToUser(row) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
      .get(email.toLowerCase()) as UserRow | undefined;
    return row ? mapRowToUser(row) : null;
  }

  async findByIdentifier(identifier: string): Promise<User | null> {
    const normalized = identifier.toLowerCase();
    const row = this.sqlite
      .prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
      .get(normalized, normalized) as UserRow | undefined;
    return row ? mapRowToUser(row) : null;
  }

  async search(query: string, excludeUserId: string, limit: number): Promise<User[]> {
    const escaped = query.replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escaped}%`;
    const rows = this.sqlite
      .prepare(
        `SELECT * FROM users
         WHERE id != ?
           AND (lower(username) LIKE ? ESCAPE '\\' OR lower(display_name) LIKE ? ESCAPE '\\')
         ORDER BY username ASC
         LIMIT ?`,
      )
      .all(excludeUserId, likePattern, likePattern, limit) as unknown as UserRow[];
    return rows.map(mapRowToUser);
  }

  async save(user: User): Promise<void> {
    try {
      this.sqlite
        .prepare(
          `INSERT INTO users (id, username, display_name, email, password_hash, avatar_url, bio, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          user.id,
          user.username,
          user.displayName,
          user.email,
          user.passwordHash,
          user.avatarUrl,
          user.bio,
          user.createdAt,
          user.updatedAt,
        );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('users.username')) {
        throw new DomainError('USERNAME_TAKEN', 'Este @username ja esta em uso.');
      }
      if (msg.includes('users.email')) {
        throw new DomainError('EMAIL_TAKEN', 'Este e-mail ja esta cadastrado.');
      }
      throw error;
    }
  }

  async update(user: User): Promise<void> {
    this.sqlite
      .prepare(
        `UPDATE users
         SET display_name = ?, avatar_url = ?, bio = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(user.displayName, user.avatarUrl, user.bio, user.updatedAt, user.id);
  }
}
