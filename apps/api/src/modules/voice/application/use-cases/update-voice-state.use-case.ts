import { VOICE_WS_EVENTS } from '@voxa/contracts';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export interface UpdateVoiceStateCommand {
  channelId: string;
  userId: string;
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
}

export class UpdateVoiceStateUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async execute(cmd: UpdateVoiceStateCommand): Promise<void> {
    const result = this.roomState.updateState(cmd.channelId, cmd.userId, {
      muted: cmd.muted,
      deafened: cmd.deafened,
      speaking: cmd.speaking,
    });

    this.realtime.emitToVoiceRoom(cmd.channelId, VOICE_WS_EVENTS.PEER_STATE, {
      channelId: cmd.channelId,
      userId: cmd.userId,
      muted: result.participant.muted,
      deafened: result.participant.deafened,
      speaking: result.participant.speaking,
    });

    if (cmd.muted !== undefined || cmd.deafened !== undefined) {
      this.realtime.emitToGroup(result.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
        groupId: result.groupId,
        channelId: cmd.channelId,
        participants: result.roomState.participants,
        activeScreenShareUserId: result.roomState.activeScreenShareUserId,
      });
    }
  }
}
