import { DomainError } from '../../../shared/domain/errors/domain.error';
import type { MessageCursor } from '../domain/repositories/channel-message.repository';

export function encodeMessageCursor(cursor: MessageCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeMessageCursor(raw?: string): MessageCursor | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }

  try {
    const json = Buffer.from(raw.trim(), 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as Partial<MessageCursor>;
    if (
      typeof parsed.createdAt !== 'string' ||
      parsed.createdAt.length === 0 ||
      typeof parsed.id !== 'string' ||
      parsed.id.length === 0
    ) {
      throw new Error('Invalid cursor fields');
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    throw new DomainError('VALIDATION_ERROR', 'Cursor de paginacao invalido.');
  }
}
