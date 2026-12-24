import { VOICE_WS_EVENTS } from '@voxa/contracts';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { VoiceRoomLifecyclePort } from '../../domain/ports/voice-room-lifecycle.port';
import type {
  LeaveRoomResult,
  VoiceRoomStatePort,
} from '../../domain/ports/voice-room-state.port';

export interface LeaveVoiceRoomCommand {
  channelId: string;
  userId: string;
  socketId?: string;
}

export class LeaveVoiceRoomUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly lifecycle?: VoiceRoomLifecyclePort,
  ) {}

  async execute(cmd: LeaveVoiceRoomCommand): Promise<void> {
    const removed = this.roomState.leaveRoom(cmd.channelId, cmd.userId, cmd.socketId);
    this.broadcastLeave(removed, 'left', 'stopped');
  }

  async executeOnDisconnect(socketId: string): Promise<void> {
    const removed = this.roomState.leaveBySocketId(socketId);
    if (!removed) {
      return;
    }
    this.broadcastLeave(removed, 'disconnect', 'disconnect');
  }

  private broadcastLeave(
    removed: LeaveRoomResult,
    leaveReason: 'left' | 'disconnect',
    screenReason: 'stopped' | 'disconnect',
  ): void {
    if (removed.roomState.participants.length === 0 && this.lifecycle) {
      this.lifecycle.notifyRoomEmpty({
        channelId: removed.channelId,
        reason: leaveReason,
      });
    }
    this.realtime.leaveSocketFromRoom(removed.socketId, `voice:${removed.channelId}`);

    if (removed.clearedScreenShare) {
      this.realtime.emitToVoiceRoom(removed.channelId, VOICE_WS_EVENTS.SCREEN_STOPPED, {
        channelId: removed.channelId,
        userId: removed.userId,
        reason: screenReason,
      });
    }

    this.realtime.emitToVoiceRoom(removed.channelId, VOICE_WS_EVENTS.PEER_LEFT, {
      channelId: removed.channelId,
      userId: removed.userId,
      reason: leaveReason,
    });

    this.realtime.emitToGroup(removed.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
      groupId: removed.groupId,
      channelId: removed.channelId,
      participants: removed.roomState.participants,
      activeScreenShareUserId: removed.roomState.activeScreenShareUserId,
    });
  }
}
