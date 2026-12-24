import type { VoiceHeartbeatAckData } from '@voxa/contracts';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export class ProcessVoiceHeartbeatUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly clock: ClockPort,
  ) {}

  async execute(cmd: {
    channelId: string;
    userId: string;
    socketId: string;
  }): Promise<VoiceHeartbeatAckData> {
    this.roomState.heartbeat(cmd.channelId, cmd.userId, cmd.socketId, this.clock.nowMs());
    return {
      serverTime: this.clock.nowIso(),
    };
  }
}
