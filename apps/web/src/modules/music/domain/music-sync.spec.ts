import { describe, expect, it } from 'vitest';
import { clamp, expectedPositionMs, formatMusicDurationLabel, formatMusicTime, positionAtReceiptMs, shouldCorrectDrift } from './music-sync';
import type { MusicRoomStateDto } from '@voxa/contracts';

function makeState(overrides: Partial<MusicRoomStateDto>): MusicRoomStateDto {
  return {
    channelId: '11111111-1111-1111-1111-111111111111',
    revision: 1,
    status: 'idle',
    currentTrack: null,
    queue: [],
    maxQueueSize: 30,
    startedAtServerMs: null,
    pausedPositionMs: null,
    serverNowMs: 10000,
    positionMs: 0,
    durationMs: 0,
    streamUrl: null,
    streamTokenExpiresAtMs: null,
    audioMimeType: null,
    lastError: null,
    ...overrides,
  };
}

const track = {
  id: 'dQw4w9WgXcQ',
  source: 'youtube' as const,
  title: 'Teste',
  channelName: 'Canal',
  durationSec: 100,
  thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
  requestedBy: { id: 'u1', displayName: 'Ana' },
  addedAtMs: 1,
};

describe('music-sync', () => {
  it('calcula posição em playing a partir da âncora do servidor', () => {
    const state = makeState({
      status: 'playing',
      currentTrack: track,
      durationMs: 100000,
      startedAtServerMs: 5000,
      serverNowMs: 8000,
    });
    expect(positionAtReceiptMs(state)).toBe(3000);
    expect(expectedPositionMs(state, 1000, 2500)).toBe(4500);
  });

  it('mantém posição congelada em paused', () => {
    const state = makeState({
      status: 'paused',
      currentTrack: track,
      durationMs: 100000,
      pausedPositionMs: 12345,
      serverNowMs: 90000,
    });
    expect(positionAtReceiptMs(state)).toBe(12345);
    expect(expectedPositionMs(state, 1000, 9000)).toBe(12345);
  });

  it('faz clamp e detecta drift acima de 1500ms', () => {
    expect(clamp(200, 0, 100)).toBe(100);
    expect(shouldCorrectDrift(1500)).toBe(false);
    expect(shouldCorrectDrift(1501)).toBe(true);
  });

  it('formata tempos', () => {
    expect(formatMusicTime(0)).toBe('0:00');
    expect(formatMusicTime(65)).toBe('1:05');
    expect(formatMusicTime(3661)).toBe('1:01:01');
    expect(formatMusicDurationLabel(0)).toBe('--:--');
  });
});
