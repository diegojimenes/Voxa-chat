import { Injectable } from '@nestjs/common';
import {
  cloneMusicRoom,
  createEmptyMusicRoom,
  type MusicRoomRecord,
} from '../../domain/entities/music-room';
import type { VoiceMusicStatePort } from '../../domain/ports/voice-music-state.port';

@Injectable()
export class InMemoryVoiceMusicStore implements VoiceMusicStatePort {
  private readonly rooms = new Map<string, MusicRoomRecord>();

  get(channelId: string): MusicRoomRecord | null {
    const current = this.rooms.get(channelId);
    return current ? cloneMusicRoom(current) : null;
  }

  transact<T>(
    channelId: string,
    fn: (current: MusicRoomRecord | null) => {
      next: MusicRoomRecord | null;
      result: T;
    },
  ): T {
    const outcome = fn(this.get(channelId));
    if (outcome.next === null) {
      this.rooms.delete(channelId);
    } else {
      this.rooms.set(channelId, cloneMusicRoom(outcome.next));
    }
    return outcome.result;
  }

  delete(channelId: string): MusicRoomRecord | null {
    const previous = this.get(channelId);
    this.rooms.delete(channelId);
    return previous;
  }

  listChannelIds(): string[] {
    return Array.from(this.rooms.keys());
  }
}
