import { describe, expect, it } from 'vitest';
import type { MusicTrackDto } from '@voxa/contracts';
import {
  assertMusicRoomInvariants,
  createEmptyMusicRoom,
  durationMsOf,
  isTrackInRoom,
  positionMsOf,
} from './music-room';

function track(id: string, durationSec: number): MusicTrackDto {
  return {
    id,
    source: 'youtube',
    title: `Track ${id}`,
    channelName: 'Channel',
    durationSec,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    requestedBy: { id: 'u1', displayName: 'User' },
    addedAtMs: 1000,
  };
}

describe('MusicRoom pure entity', () => {
  it('starts idle with empty queue and zero position', () => {
    const room = createEmptyMusicRoom('channel-1');
    expect(room.status).toBe('idle');
    expect(positionMsOf(room, 5000)).toBe(0);
    expect(durationMsOf(room.currentTrack)).toBe(0);
    expect(assertMusicRoomInvariants(room)).toBeUndefined();
  });

  it('computes position from startedAtServerMs and clamps to duration', () => {
    const room = createEmptyMusicRoom('channel-1');
    room.status = 'playing';
    room.prepared = true;
    room.currentTrack = track('dQw4w9WgXcQ', 10);
    room.startedAtServerMs = 1000;
    expect(positionMsOf(room, 4000)).toBe(3000);
    expect(positionMsOf(room, 50000)).toBe(10000);
    expect(positionMsOf(room, 500)).toBe(0);
    expect(assertMusicRoomInvariants(room)).toBeUndefined();
  });

  it('freezes position when paused', () => {
    const room = createEmptyMusicRoom('channel-1');
    room.status = 'paused';
    room.prepared = true;
    room.currentTrack = track('dQw4w9WgXcQ', 10);
    room.pausedPositionMs = 4200;
    expect(positionMsOf(room, 999999)).toBe(4200);
    expect(assertMusicRoomInvariants(room)).toBeUndefined();
  });

  it('enforces invariants on invalid states', () => {
    const idle = createEmptyMusicRoom('c');
    idle.currentTrack = track('dQw4w9WgXcQ', 10);
    expect(() => assertMusicRoomInvariants(idle)).toThrow('Invalid idle');

    const loading = createEmptyMusicRoom('c');
    loading.status = 'loading';
    expect(() => assertMusicRoomInvariants(loading)).toThrow('Invalid loading');

    const playing = createEmptyMusicRoom('c');
    playing.status = 'playing';
    playing.currentTrack = track('dQw4w9WgXcQ', 10);
    expect(() => assertMusicRoomInvariants(playing)).toThrow('Invalid playing');
  });

  it('detects current track and queued tracks', () => {
    const room = createEmptyMusicRoom('c');
    room.currentTrack = track('dQw4w9WgXcQ', 10);
    room.queue = [track('aaaaaaaaaaa', 10)];
    expect(isTrackInRoom(room, 'dQw4w9WgXcQ')).toBe(true);
    expect(isTrackInRoom(room, 'aaaaaaaaaaa')).toBe(true);
    expect(isTrackInRoom(room, 'bbbbbbbbbbb')).toBe(false);
  });

  it('does not clamp elapsed position when durationSec is 0 (client_sync fallback)', () => {
    const room = createEmptyMusicRoom('channel-1');
    room.status = 'playing';
    room.prepared = true;
    room.currentTrack = track('dQw4w9WgXcQ', 0);
    room.startedAtServerMs = 1000;
    expect(positionMsOf(room, 46_000)).toBe(45_000);

    room.status = 'paused';
    room.startedAtServerMs = null;
    room.pausedPositionMs = 45_000;
    expect(positionMsOf(room, 999_999)).toBe(45_000);
  });
});