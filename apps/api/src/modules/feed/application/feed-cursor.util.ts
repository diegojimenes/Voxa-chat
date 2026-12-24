import { DomainError } from '../../../shared/domain/errors/domain.error';
import type { FeedCursor } from '../domain/repositories/post.repository';

export function encodeFeedCursor(cursor: FeedCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeFeedCursor(raw?: string): FeedCursor | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }

  try {
    const json = Buffer.from(raw.trim(), 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as Partial<FeedCursor>;
    if (
      typeof parsed.createdAt !== 'string' ||
      parsed.createdAt.length === 0 ||
      typeof parsed.id !== 'string' ||
      parsed.id.length === 0
    ) {
      throw new Error('Invalid cursor');
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    throw new DomainError('VALIDATION_ERROR', 'Cursor de paginacao invalido.');
  }
}
