import type { MusicRoomRecord } from '../entities/music-room';

export const VOICE_MUSIC_STATE_PORT = Symbol('VOICE_MUSIC_STATE_PORT');

export interface VoiceMusicStatePort {
  get(channelId: string): MusicRoomRecord | null;
  transact<T>(
    channelId: string,
    fn: (current: MusicRoomRecord | null) => {
      next: MusicRoomRecord | null;
      result: T;
    },
  ): T;
  delete(channelId: string): MusicRoomRecord | null;
  listChannelIds(): string[];
}
