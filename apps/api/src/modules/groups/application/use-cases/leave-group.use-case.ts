import { VOICE_WS_EVENTS } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { VoiceRoomLifecyclePort } from '../../../voice/domain/ports/voice-room-lifecycle.port';
import type { VoiceRoomStatePort } from '../../../voice/domain/ports/voice-room-state.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';

export class LeaveGroupUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly realtime: RealtimeEmitterPort,
    private readonly voiceRoomState?: VoiceRoomStatePort | null,
    private readonly voiceLifecycle?: VoiceRoomLifecyclePort | null,
  ) {}

  async execute(userId: string, groupId: string): Promise<void> {
    const group = await this.groups.findById(groupId);
    if (!group) {
      throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    }

    const membership = await this.groups.findMembership(groupId, userId);
    if (!membership) {
      throw new DomainError('FORBIDDEN', 'Voce nao faz parte deste grupo.');
    }

    if (membership.role === 'OWNER') {
      throw new DomainError(
        'OWNER_CANNOT_LEAVE',
        'O dono do grupo nao pode sair sem transferir ou encerrar o grupo.',
      );
    }

    const channels = await this.groups.listChannelsForGroup(groupId);
    await this.groups.removeMember(groupId, userId);
    this.realtime.leaveUserSocketsFromRoom(userId, `group:${groupId}`);

    for (const channel of channels) {
      this.realtime.leaveUserSocketsFromRoom(userId, `channel:${channel.id}`);
      this.realtime.leaveUserSocketsFromRoom(userId, `voice:${channel.id}`);

      if (this.voiceRoomState?.isUserInRoom(channel.id, userId)) {
        const removed = this.voiceRoomState.leaveRoom(channel.id, userId);
        if (removed.roomState.participants.length === 0 && this.voiceLifecycle) {
          this.voiceLifecycle.notifyRoomEmpty({
            channelId: removed.channelId,
            reason: 'left',
          });
        }
        if (removed.clearedScreenShare) {
          this.realtime.emitToVoiceRoom(removed.channelId, VOICE_WS_EVENTS.SCREEN_STOPPED, {
            channelId: removed.channelId,
            userId: removed.userId,
            reason: 'stopped',
          });
        }
        this.realtime.emitToVoiceRoom(removed.channelId, VOICE_WS_EVENTS.PEER_LEFT, {
          channelId: removed.channelId,
          userId: removed.userId,
          reason: 'left',
        });
        this.realtime.emitToGroup(removed.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
          groupId: removed.groupId,
          channelId: removed.channelId,
          participants: removed.roomState.participants,
          activeScreenShareUserId: removed.roomState.activeScreenShareUserId,
        });
      }
    }
  }
}
