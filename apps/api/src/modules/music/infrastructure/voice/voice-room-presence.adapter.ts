import { Inject, Injectable } from '@nestjs/common';
import {
  VOICE_ROOM_STATE_PORT,
  type VoiceRoomStatePort,
} from '../../../voice/domain/ports/voice-room-state.port';
import type { MusicRoomPresencePort } from '../../domain/ports/music-room-presence.port';

@Injectable()
export class VoiceRoomPresenceAdapter implements MusicRoomPresencePort {
  constructor(
    @Inject(VOICE_ROOM_STATE_PORT)
    private readonly voiceRoomState: VoiceRoomStatePort,
  ) {}

  isUserInRoom(channelId: string, userId: string): boolean {
    return this.voiceRoomState.isUserInRoom(channelId, userId);
  }
}
