import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import { resolveMusicStreamRange } from './music-stream.range';

describe('resolveMusicStreamRange', () => {
  const SIZE = 1000;

  it('returns 200 full file when Range absent', () => {
    expect(resolveMusicStreamRange(undefined, SIZE)).toEqual({
      status: 200,
      start: 0,
      end: 999,
      length: 1000,
    });
  });

  it.each([
    ['bytes=0-99', 206, 0, 99, 100],
    ['bytes=100-', 206, 100, 999, 900],
    ['bytes=-50', 206, 950, 999, 50],
    ['bytes=0-5000', 206, 0, 999, 1000],
    ['bytes=-5000', 206, 0, 999, 1000],
    ['bytes=999-999', 206, 999, 999, 1],
  ])('parses %s', (header, status, start, end, length) => {
    expect(resolveMusicStreamRange(header, SIZE)).toEqual({ status, start, end, length });
  });

  it.each([
    'bytes=1000-',
    'bytes=500-100',
    'bytes=-0',
    'bytes=0-1,4-5',
    'items=0-99',
    'bytes=abc-def',
    'bytes=-',
    'garbage',
  ])('rejects %s with 416 details', (header) => {
    try {
      resolveMusicStreamRange(header, SIZE);
      throw new Error('Expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('MUSIC_RANGE_NOT_SATISFIABLE');
      expect((error as DomainError).details?.contentRange).toBe('bytes */1000');
    }
  });
});
