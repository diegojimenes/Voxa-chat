import { VOICE_MAX_PARTICIPANTS, type VoiceRoomStateDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { VoiceChannelSnapshot } from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import { VoiceParticipant } from './voice-participant.entity';

export class VoiceRoom {
  private readonly participants = new Map<string, VoiceParticipant>();
  private activeScreenShareUserId: string | null = null;

  constructor(
    public readonly channelId: string,
    public readonly groupId: string,
    public readonly maxParticipants: number = VOICE_MAX_PARTICIPANTS,
  ) {}

  get participantCount(): number {
    return this.participants.size;
  }

  get screenShareOwnerId(): string | null {
    return this.activeScreenShareUserId;
  }

  hasParticipant(userId: string): boolean {
    return this.participants.has(userId);
  }

  getParticipant(userId: string): VoiceParticipant | null {
    return this.participants.get(userId) ?? null;
  }

  hasCapacityFor(userId: string): boolean {
    if (this.participants.has(userId)) {
      return true;
    }
    return this.participants.size < this.maxParticipants;
  }

  addOrReplaceParticipant(participant: VoiceParticipant): {
    replacedSocketId: string | null;
    clearedScreenShare: boolean;
  } {
    if (!this.hasCapacityFor(participant.userId)) {
      throw new DomainError(
        'VOICE_ROOM_FULL',
        `A sala de voz atingiu o limite maximo de ${this.maxParticipants} participantes.`,
        { maxParticipants: this.maxParticipants },
      );
    }

    const previous = this.participants.get(participant.userId) ?? null;
    let clearedScreenShare = false;

    if (previous && this.activeScreenShareUserId === participant.userId) {
      this.activeScreenShareUserId = null;
      clearedScreenShare = true;
    }

    this.participants.set(participant.userId, participant);
    return {
      replacedSocketId: previous ? previous.socketId : null,
      clearedScreenShare,
    };
  }

  removeParticipant(userId: string): {
    removed: VoiceParticipant;
    clearedScreenShare: boolean;
  } | null {
    const existing = this.participants.get(userId);
    if (!existing) {
      return null;
    }

    this.participants.delete(userId);
    let clearedScreenShare = false;
    if (this.activeScreenShareUserId === userId) {
      this.activeScreenShareUserId = null;
      clearedScreenShare = true;
    }

    return {
      removed: existing,
      clearedScreenShare,
    };
  }

  updateParticipantState(
    userId: string,
    patch: { muted?: boolean; deafened?: boolean; speaking?: boolean },
  ): VoiceParticipant {
    const existing = this.participants.get(userId);
    if (!existing) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    const updated = existing.withState(patch);
    this.participants.set(userId, updated);
    return updated;
  }

  touchHeartbeat(userId: string, nowMs: number): void {
    const existing = this.participants.get(userId);
    if (!existing) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }
    this.participants.set(userId, existing.withHeartbeat(nowMs));
  }

  tryStartScreenShare(userId: string): void {
    const participant = this.participants.get(userId);
    if (!participant) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Entre na sala de voz antes de transmitir sua tela.',
      );
    }

    if (
      this.activeScreenShareUserId !== null &&
      this.activeScreenShareUserId !== userId
    ) {
      throw new DomainError(
        'SCREEN_SHARE_ALREADY_ACTIVE',
        'Ja existe uma transmissao de tela ativa nesta sala de voz.',
        { activeScreenShareUserId: this.activeScreenShareUserId },
      );
    }

    this.activeScreenShareUserId = userId;
    this.participants.set(userId, participant.withState({ screenSharing: true }));
  }

  stopScreenShare(userId: string): void {
    const participant = this.participants.get(userId);
    if (!participant) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce nao esta conectado nesta sala de voz.',
      );
    }

    if (this.activeScreenShareUserId !== userId) {
      throw new DomainError(
        'SCREEN_SHARE_NOT_OWNER',
        'Apenas quem iniciou a transmissao de tela pode encerra-la.',
      );
    }

    this.activeScreenShareUserId = null;
    this.participants.set(userId, participant.withState({ screenSharing: false }));
  }

  findStaleParticipants(nowMs: number, ttlMs: number): VoiceParticipant[] {
    const stale: VoiceParticipant[] = [];
    for (const participant of this.participants.values()) {
      if (nowMs - participant.lastHeartbeatAt > ttlMs) {
        stale.push(participant);
      }
    }
    return stale;
  }

  isEmpty(): boolean {
    return this.participants.size === 0;
  }

  toStateDto(): VoiceRoomStateDto {
    return {
      channelId: this.channelId,
      maxParticipants: this.maxParticipants,
      participants: Array.from(this.participants.values()).map((p) => p.toDto()),
      activeScreenShareUserId: this.activeScreenShareUserId,
    };
  }

  toSnapshot(): VoiceChannelSnapshot {
    return {
      channelId: this.channelId,
      participants: Array.from(this.participants.values()).map((p) => p.toDto()),
      activeScreenShareUserId: this.activeScreenShareUserId,
    };
  }
}
