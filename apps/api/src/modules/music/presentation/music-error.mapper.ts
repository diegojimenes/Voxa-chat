import type { ErrorCode } from '@voxa/contracts';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import { MUSIC_ERROR_MESSAGES } from '../infrastructure/provider/yt-dlp.error-classifier';

export interface SafeMusicErrorPayload {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

const ALLOWED_DETAIL_KEYS = new Set([
  'issues',
  'maxDurationSec',
  'maxQueueSize',
  'contentRange',
  'category',
]);

function sanitizeDetails(
  details: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!details) {
    return undefined;
  }
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (!ALLOWED_DETAIL_KEYS.has(key)) {
      continue;
    }
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      safe[key] = value;
    } else if (key === 'issues' && Array.isArray(value)) {
      safe[key] = value
        .filter(
          (issue: unknown): issue is { path: string; message: string } =>
            typeof issue === 'object' &&
            issue !== null &&
            'path' in issue &&
            'message' in issue,
        )
        .slice(0, 10)
        .map((issue) => ({
          path: String(issue.path).slice(0, 120),
          message: String(issue.message).slice(0, 200),
        }));
    }
  }
  return Object.keys(safe).length > 0 ? safe : undefined;
}

/** Converts DomainError into a PT-BR safe payload; never leaks stderr/URL/token. */
export function mapMusicError(error: unknown): SafeMusicErrorPayload {
  if (error instanceof DomainError) {
    const known = (MUSIC_ERROR_MESSAGES as Record<string, string>)[error.code];
    const details = sanitizeDetails(error.details);
    return {
      code: error.code,
      message: known ?? error.message,
      ...(details ? { details } : {}),
    };
  }
  return {
    code: 'MUSIC_PROVIDER_UNAVAILABLE',
    message: MUSIC_ERROR_MESSAGES.MUSIC_PROVIDER_UNAVAILABLE,
  };
}
