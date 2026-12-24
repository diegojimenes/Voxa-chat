import {
  VOICE_MAX_PARTICIPANTS,
  VOICE_WS_EVENTS,
  type VoiceJoinAckData,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { GroupMembershipCheckerPort } from '../../../../shared/domain/ports/group-membership-checker.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { IceConfigPort } from '../../domain/ports/ice-config.port';
import type { VoiceRoomLifecyclePort } from '../../domain/ports/voice-room-lifecycle.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export interface JoinVoiceRoomCommand {
  channelId: string;
  userId: string;
  socketId: string;
  muted?: boolean;
  deafened?: boolean;
}

export class JoinVoiceRoomUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly iceConfig: IceConfigPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly clock: ClockPort,
    private readonly defaultMaxParticipants: number = VOICE_MAX_PARTICIPANTS,
    private readonly channelAccess?: ChannelAccessPort,
    private readonly groupMembership?: GroupMembershipCheckerPort,
    private readonly lifecycle?: VoiceRoomLifecyclePort,
  ) {}

  async execute(cmd: JoinVoiceRoomCommand): Promise<VoiceJoinAckData> {
    let groupId = cmd.channelId;
    let maxParticipants = this.defaultMaxParticipants;

    if (this.channelAccess) {
      const channel = await this.channelAccess.assertChannelAccess(
        cmd.channelId,
        cmd.userId,
        'VOICE',
      );
      groupId = channel.groupId;
      maxParticipants = Math.min(
        channel.maxParticipants ?? this.defaultMaxParticipants,
        this.defaultMaxParticipants,
      );

      if (this.groupMembership) {
        const isMember = await this.groupMembership.isMember(groupId, cmd.userId);
        if (!isMember) {
          throw new DomainError(
            'FORBIDDEN',
            'Voce nao pertence ao grupo desta sala de voz.',
          );
        }
      }
    }

    const profile = await this.userProfiles.findPublicById(cmd.userId);
    if (!profile) {
      throw new DomainError('UNAUTHORIZED', 'Usuario nao encontrado.');
    }

    const deafened = Boolean(cmd.deafened);
    const muted = deafened ? true : Boolean(cmd.muted);

    // Strictly synchronous atomic join (CB05 checked before touching any previous room)
    const result = this.roomState.tryJoinRoom(cmd.channelId, groupId, maxParticipants, {
      userId: profile.id,
      socketId: cmd.socketId,
      username: profile.username,
      displayName: profile.displayName,
      avatarUrl: profile.avatarUrl,
      muted,
      deafened,
      joinedAt: this.clock.nowIso(),
      nowMs: this.clock.nowMs(),
    });

    if (result.replacedSession) {
      const prev = result.replacedSession;
      this.realtime.leaveSocketFromRoom(prev.previousSocketId, `voice:${prev.channelId}`);
      this.realtime.emitToSocket(prev.previousSocketId, VOICE_WS_EVENTS.SESSION_REPLACED, {
        previousChannelId: prev.channelId,
        newChannelId: cmd.channelId,
      });

      if (prev.clearedScreenShare) {
        this.realtime.emitToVoiceRoom(prev.channelId, VOICE_WS_EVENTS.SCREEN_STOPPED, {
          channelId: prev.channelId,
          userId: cmd.userId,
          reason: 'disconnect',
        });
      }

      if (prev.channelId !== cmd.channelId) {
        if (prev.roomState.participants.length === 0 && this.lifecycle) {
          this.lifecycle.notifyRoomEmpty({
            channelId: prev.channelId,
            reason: 'replaced',
          });
        }
        this.realtime.emitToVoiceRoom(prev.channelId, VOICE_WS_EVENTS.PEER_LEFT, {
          channelId: prev.channelId,
          userId: cmd.userId,
          reason: 'replaced',
        });
        this.realtime.emitToGroup(prev.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
          groupId: prev.groupId,
          channelId: prev.channelId,
          participants: prev.roomState.participants,
          activeScreenShareUserId: prev.roomState.activeScreenShareUserId,
        });
      } else {
        this.realtime.emitToVoiceRoom(
          cmd.channelId,
          VOICE_WS_EVENTS.PEER_LEFT,
          {
            channelId: cmd.channelId,
            userId: cmd.userId,
            reason: 'replaced',
          },
          { excludeSocketId: cmd.socketId },
        );
      }
    }

    this.realtime.joinSocketToRoom(cmd.socketId, `voice:${cmd.channelId}`);

    this.realtime.emitToVoiceRoom(
      cmd.channelId,
      VOICE_WS_EVENTS.PEER_JOINED,
      {
        channelId: cmd.channelId,
        participant: result.participant,
      },
      { excludeSocketId: cmd.socketId },
    );

    this.realtime.emitToGroup(result.groupId, VOICE_WS_EVENTS.CHANNEL_OCCUPANCY, {
      groupId: result.groupId,
      channelId: cmd.channelId,
      participants: result.room.participants,
      activeScreenShareUserId: result.room.activeScreenShareUserId,
    });

    return {
      room: result.room,
      iceServers: this.iceConfig.getIceServers(),
    };
  }
}
