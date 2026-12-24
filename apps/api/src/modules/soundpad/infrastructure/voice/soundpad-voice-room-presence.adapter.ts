import { Inject, Injectable } from '@nestjs/common';
import {
  VOICE_ROOM_STATE_PORT,
  type VoiceRoomStatePort,
} from '../../../voice/domain/ports/voice-room-state.port';
import type { SoundpadRoomPresencePort } from '../../domain/ports/soundpad-room-presence.port';

@Injectable()
export class SoundpadVoiceRoomPresenceAdapter implements SoundpadRoomPresencePort {
  constructor(
    @Inject(VOICE_ROOM_STATE_PORT)
    private readonly voiceRooms: VoiceRoomStatePort,
  ) {}

  isUserInRoom(channelId: string, userId: string): boolean {
    const state = this.voiceRooms.getRoomState(channelId);
    return state.participants.some((participant) => participant.userId === userId);
  }

  hasActiveParticipants(channelId: string): boolean {
    const state = this.voiceRooms.getRoomState(channelId);
    return state.participants.length > 0;
  }
}
