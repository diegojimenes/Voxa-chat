import { describe, expect, it } from 'vitest';
import { resolveSoundpadAudioRange } from './soundpad-audio.range';

describe('resolveSoundpadAudioRange', () => {
  it('returns 200 full range when header is absent or empty', () => {
    expect(resolveSoundpadAudioRange(undefined, 1000)).toEqual({
      status: 200,
      start: 0,
      end: 999,
      length: 1000,
    });
    expect(resolveSoundpadAudioRange('   ', 1000)).toEqual({
      status: 200,
      start: 0,
      end: 999,
      length: 1000,
    });
  });

  it('returns 206 partial content for explicit, open-ended and suffix ranges', () => {
    expect(resolveSoundpadAudioRange('bytes=0-99', 1000)).toEqual({
      status: 206,
      start: 0,
      end: 99,
      length: 100,
    });
    expect(resolveSoundpadAudioRange('bytes=500-', 1000)).toEqual({
      status: 206,
      start: 500,
      end: 999,
      length: 500,
    });
    expect(resolveSoundpadAudioRange('bytes=-200', 1000)).toEqual({
      status: 206,
      start: 800,
      end: 999,
      length: 200,
    });
  });

  it('throws SOUNDPAD_RANGE_NOT_SATISFIABLE on malformed, multi or out-of-bounds ranges', () => {
    for (const bad of ['bytes=1000-1001', 'bytes=500-400', 'bytes=0-10,20-30', 'items=0-5', 'bytes=-']) {
      expect(() => resolveSoundpadAudioRange(bad, 1000)).toThrow(/Intervalo/);
    }
  });
});
