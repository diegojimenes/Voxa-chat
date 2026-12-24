import { VOICE_WS_EVENTS } from '@voxa/contracts';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export class StopScreenShareUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async execute(cmd: { channelId: string; userId: string }): Promise<void> {
    const result = this.roomState.stopScreenShare(cmd.channelId, cmd.userId);

    this.realtime.emitToVoiceRoom(cmd.channelId, VOICE_WS_EVENTS.SCREEN_STOPPED, {
      channelId: cmd.channelId,
      userId: cmd.userId,
      reason: 'stopped',
    });

    this.realtime.emitToGroup(result.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
      groupId: result.groupId,
      channelId: cmd.channelId,
      participants: result.roomState.participants,
      activeScreenShareUserId: result.roomState.activeScreenShareUserId,
    });
  }
}
