import { VOICE_WS_EVENTS } from '@voxa/contracts';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { VoiceRoomLifecyclePort } from '../../domain/ports/voice-room-lifecycle.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export class CleanupStaleVoiceSessionsUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly clock: ClockPort,
    private readonly ttlMs: number = 30000,
    private readonly lifecycle?: VoiceRoomLifecyclePort,
  ) {}

  async execute(): Promise<number> {
    const removedSessions = this.roomState.removeStaleSessions(
      this.clock.nowMs(),
      this.ttlMs,
    );

    for (const removed of removedSessions) {
      if (removed.roomState.participants.length === 0 && this.lifecycle) {
        this.lifecycle.notifyRoomEmpty({
          channelId: removed.channelId,
          reason: 'stale_timeout',
        });
      }
      this.realtime.leaveSocketFromRoom(removed.socketId, `voice:${removed.channelId}`);

      if (removed.clearedScreenShare) {
        this.realtime.emitToVoiceRoom(removed.channelId, VOICE_WS_EVENTS.SCREEN_STOPPED, {
          channelId: removed.channelId,
          userId: removed.userId,
          reason: 'timeout',
        });
      }

      this.realtime.emitToVoiceRoom(removed.channelId, VOICE_WS_EVENTS.PEER_LEFT, {
        channelId: removed.channelId,
        userId: removed.userId,
        reason: 'timeout',
      });

      this.realtime.emitToGroup(removed.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
        groupId: removed.groupId,
        channelId: removed.channelId,
        participants: removed.roomState.participants,
        activeScreenShareUserId: removed.roomState.activeScreenShareUserId,
      });
    }

    return removedSessions.length;
  }
}
