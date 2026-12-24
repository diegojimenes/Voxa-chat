import { Injectable } from '@nestjs/common';
import { VOICE_MAX_PARTICIPANTS, type VoiceRoomStateDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  VoiceChannelSnapshot,
  VoiceOccupancyReaderPort,
} from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import { VoiceParticipant } from '../../domain/entities/voice-participant.entity';
import { VoiceRoom } from '../../domain/entities/voice-room.entity';
import type {
  JoinVoiceParticipantInput,
  LeaveRoomResult,
  ReplacedPreviousSession,
  ScreenShareMutationResult,
  TryJoinRoomResult,
  UpdateVoiceStateResult,
  VoiceRoomStatePort,
} from '../../domain/ports/voice-room-state.port';

interface SocketSessionRef {
  userId: string;
  channelId: string;
}

@Injectable()
export class InMemoryVoiceRoomStore
  implements VoiceRoomStatePort, VoiceOccupancyReaderPort
{
  private readonly rooms = new Map<string, VoiceRoom>();
  private readonly userToChannel = new Map<string, string>();
  private readonly socketToSession = new Map<string, SocketSessionRef>();

  /**
   * Strictly synchronous atomic join:
   * 1. Validates destination room capacity BEFORE removing any existing session (CB05).
   * 2. Atomically replaces existing session in previous room or same room.
   * 3. Inserts participant into destination room.
   */
  tryJoinRoom(
    channelId: string,
    groupId: string,
    maxParticipants: number,
    input: JoinVoiceParticipantInput,
  ): TryJoinRoomResult {
    const existingDestRoom = this.rooms.get(channelId);
    if (existingDestRoom && !existingDestRoom.hasCapacityFor(input.userId)) {
      throw new DomainError(
        'VOICE_ROOM_FULL',
        `A sala de voz atingiu o limite maximo de ${existingDestRoom.maxParticipants} participantes.`,
        { maxParticipants: existingDestRoom.maxParticipants },
      );
    }

    if (!existingDestRoom && maxParticipants < 1) {
      throw new DomainError(
        'VOICE_ROOM_FULL',
        'A sala de voz atingiu o limite maximo de participantes.',
        { maxParticipants },
      );
    }

    let replacedSession: ReplacedPreviousSession | null = null;
    const previousChannelId = this.userToChannel.get(input.userId);

    if (previousChannelId && previousChannelId !== channelId) {
      const prevRoom = this.rooms.get(previousChannelId);
      if (prevRoom) {
        const removed = prevRoom.removeParticipant(input.userId);
        if (removed) {
          this.socketToSession.delete(removed.removed.socketId);
          const prevRoomState = prevRoom.toStateDto();
          if (prevRoom.isEmpty()) {
            this.rooms.delete(previousChannelId);
          }
          replacedSession = {
            channelId: previousChannelId,
            groupId: prevRoom.groupId,
            previousSocketId: removed.removed.socketId,
            clearedScreenShare: removed.clearedScreenShare,
            roomState: prevRoomState,
          };
        }
      }
      this.userToChannel.delete(input.userId);
    }

    let destRoom = this.rooms.get(channelId);
    if (!destRoom) {
      destRoom = new VoiceRoom(channelId, groupId, maxParticipants);
      this.rooms.set(channelId, destRoom);
    }

    const participant = new VoiceParticipant({
      userId: input.userId,
      socketId: input.socketId,
      username: input.username,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      muted: input.muted,
      deafened: input.deafened,
      speaking: false,
      screenSharing: false,
      joinedAt: input.joinedAt,
      lastHeartbeatAt: input.nowMs,
    });

    const { replacedSocketId, clearedScreenShare } =
      destRoom.addOrReplaceParticipant(participant);

    if (replacedSocketId) {
      this.socketToSession.delete(replacedSocketId);
      if (replacedSocketId !== input.socketId) {
        replacedSession = {
          channelId,
          groupId: destRoom.groupId,
          previousSocketId: replacedSocketId,
          clearedScreenShare,
          roomState: destRoom.toStateDto(),
        };
      }
    }

    this.userToChannel.set(input.userId, channelId);
    this.socketToSession.set(input.socketId, {
      userId: input.userId,
      channelId,
    });

    return {
      groupId: destRoom.groupId,
      room: destRoom.toStateDto(),
      participant: participant.toDto(),
      replacedSession,
    };
  }

  leaveRoom(channelId: string, userId: string, socketId?: string): LeaveRoomResult {
    const room = this.rooms.get(channelId);
    if (!room) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    const existing = room.getParticipant(userId);
    if (!existing || (socketId !== undefined && existing.socketId !== socketId)) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    const removed = room.removeParticipant(userId);
    if (!removed) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    this.userToChannel.delete(userId);
    this.socketToSession.delete(removed.removed.socketId);

    const roomState = room.toStateDto();
    if (room.isEmpty()) {
      this.rooms.delete(channelId);
    }

    return {
      channelId,
      groupId: room.groupId,
      userId,
      socketId: removed.removed.socketId,
      clearedScreenShare: removed.clearedScreenShare,
      roomState,
    };
  }

  leaveBySocketId(socketId: string): LeaveRoomResult | null {
    const ref = this.socketToSession.get(socketId);
    if (!ref) {
      return null;
    }

    const room = this.rooms.get(ref.channelId);
    if (!room) {
      this.socketToSession.delete(socketId);
      return null;
    }

    const existing = room.getParticipant(ref.userId);
    if (!existing || existing.socketId !== socketId) {
      this.socketToSession.delete(socketId);
      return null;
    }

    const removed = room.removeParticipant(ref.userId);
    this.socketToSession.delete(socketId);
    this.userToChannel.delete(ref.userId);

    if (!removed) {
      return null;
    }

    const roomState = room.toStateDto();
    if (room.isEmpty()) {
      this.rooms.delete(ref.channelId);
    }

    return {
      channelId: ref.channelId,
      groupId: room.groupId,
      userId: ref.userId,
      socketId,
      clearedScreenShare: removed.clearedScreenShare,
      roomState,
    };
  }

  updateState(
    channelId: string,
    userId: string,
    patch: { muted?: boolean; deafened?: boolean; speaking?: boolean },
  ): UpdateVoiceStateResult {
    const room = this.rooms.get(channelId);
    if (!room) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    const updated = room.updateParticipantState(userId, patch);
    return {
      groupId: room.groupId,
      participant: updated.toDto(),
      roomState: room.toStateDto(),
    };
  }

  heartbeat(channelId: string, userId: string, socketId: string, nowMs: number): void {
    const room = this.rooms.get(channelId);
    if (!room) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }
    const existing = room.getParticipant(userId);
    if (!existing || existing.socketId !== socketId) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }
    room.touchHeartbeat(userId, nowMs);
  }

  tryStartScreenShare(channelId: string, userId: string): ScreenShareMutationResult {
    const room = this.rooms.get(channelId);
    if (!room) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Entre na sala de voz antes de transmitir sua tela.',
      );
    }

    room.tryStartScreenShare(userId);
    return {
      groupId: room.groupId,
      roomState: room.toStateDto(),
    };
  }

  stopScreenShare(channelId: string, userId: string): ScreenShareMutationResult {
    const room = this.rooms.get(channelId);
    if (!room) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    room.stopScreenShare(userId);
    return {
      groupId: room.groupId,
      roomState: room.toStateDto(),
    };
  }

  getParticipantSocketInRoom(channelId: string, userId: string): string | null {
    const room = this.rooms.get(channelId);
    return room?.getParticipant(userId)?.socketId ?? null;
  }

  isUserInRoom(channelId: string, userId: string): boolean {
    return this.rooms.get(channelId)?.hasParticipant(userId) ?? false;
  }

  getRoomState(
    channelId: string,
    defaultMaxParticipants: number = VOICE_MAX_PARTICIPANTS,
  ): VoiceRoomStateDto {
    const room = this.rooms.get(channelId);
    if (!room) {
      return {
        channelId,
        maxParticipants: defaultMaxParticipants,
        participants: [],
        activeScreenShareUserId: null,
      };
    }
    return room.toStateDto();
  }

  removeStaleSessions(nowMs: number, ttlMs: number): LeaveRoomResult[] {
    const results: LeaveRoomResult[] = [];
    for (const [channelId, room] of Array.from(this.rooms.entries())) {
      const stale = room.findStaleParticipants(nowMs, ttlMs);
      for (const participant of stale) {
        const removed = room.removeParticipant(participant.userId);
        if (!removed) continue;
        this.socketToSession.delete(removed.removed.socketId);
        if (this.userToChannel.get(participant.userId) === channelId) {
          this.userToChannel.delete(participant.userId);
        }
        results.push({
          channelId,
          groupId: room.groupId,
          userId: participant.userId,
          socketId: removed.removed.socketId,
          clearedScreenShare: removed.clearedScreenShare,
          roomState: room.toStateDto(),
        });
      }
      if (room.isEmpty()) {
        this.rooms.delete(channelId);
      }
    }
    return results;
  }

  // VoiceOccupancyReaderPort implementation
  getParticipantCount(channelId: string): number {
    return this.rooms.get(channelId)?.participantCount ?? 0;
  }

  getChannelSnapshot(channelId: string): VoiceChannelSnapshot {
    const room = this.rooms.get(channelId);
    if (!room) {
      return {
        channelId,
        participants: [],
        activeScreenShareUserId: null,
      };
    }
    return room.toSnapshot();
  }

  getCountsByChannelIds(channelIds: string[]): Map<string, number> {
    const map = new Map<string, number>();
    for (const id of channelIds) {
      map.set(id, this.getParticipantCount(id));
    }
    return map;
  }
}
