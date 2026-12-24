import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import { mapMusicError } from './music-error.mapper';

describe('mapMusicError', () => {
  it('maps known domain errors without leaking details', () => {
    const payload = mapMusicError(
      new DomainError('MUSIC_PROVIDER_UNAVAILABLE', 'raw stderr: SIGN IN TO CONFIRM', {
        stderr: 'secret',
        category: 'blocked',
      }),
    );
    expect(payload.code).toBe('MUSIC_PROVIDER_UNAVAILABLE');
    expect(payload.message).not.toContain('stderr');
    expect(payload.details).toEqual({ category: 'blocked' });
  });

  it('keeps allowed details only', () => {
    const payload = mapMusicError(
      new DomainError('MUSIC_TRACK_TOO_LONG', 'long', { maxDurationSec: 1200, url: 'https://secret' }),
    );
    expect(payload.details).toEqual({ maxDurationSec: 1200 });
  });

  it('maps unexpected errors to generic safe payload', () => {
    expect(mapMusicError(new Error('boom')).code).toBe('MUSIC_PROVIDER_UNAVAILABLE');
  });
});
