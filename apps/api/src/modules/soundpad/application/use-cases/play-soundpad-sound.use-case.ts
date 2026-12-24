import {
  SOUNDPAD_WS_EVENTS,
  type SoundpadPlayAckData,
  type SoundpadPlayedEvent,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { SoundpadCooldownPort } from '../../domain/ports/soundpad-cooldown.port';
import type { SoundpadRoomPresencePort } from '../../domain/ports/soundpad-room-presence.port';
import type { SoundpadSoundRepository } from '../../domain/repositories/soundpad-sound.repository';
import type { SoundpadDtoMapper } from '../services/soundpad-dto.mapper';

export interface PlaySoundpadCommand {
  channelId: string;
  userId: string;
  soundId: string;
}

export class PlaySoundpadSoundUseCase {
  constructor(
    private readonly presence: SoundpadRoomPresencePort,
    private readonly repository: SoundpadSoundRepository,
    private readonly cooldown: SoundpadCooldownPort,
    private readonly mapper: SoundpadDtoMapper,
    private readonly realtime: RealtimeEmitterPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly cooldownMs: number,
  ) {}

  async execute(cmd: PlaySoundpadCommand): Promise<SoundpadPlayAckData> {
    if (!this.presence.isUserInRoom(cmd.channelId, cmd.userId)) {
      throw new DomainError(
        'FORBIDDEN',
        'Entre na sala de voz para usar o Soundpad.',
      );
    }

    const sound = await this.repository.findById(cmd.soundId);
    if (!sound) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Som não encontrado.');
    }

    if (!sound.canBePlayedBy(cmd.userId)) {
      throw new DomainError(
        'FORBIDDEN',
        'Você não tem permissão para tocar este som.',
      );
    }

    const nowMs = this.clock.nowMs();
    const decision = this.cooldown.tryAcquire(
      cmd.channelId,
      cmd.userId,
      nowMs,
      this.cooldownMs,
    );
    if (!decision.allowed) {
      throw new DomainError(
        'SOUNDPAD_COOLDOWN_ACTIVE',
        'Aguarde um instante antes de tocar outro som.',
        { retryAfterMs: decision.retryAfterMs },
      );
    }

    const profile = await this.userProfiles.findPublicById(cmd.userId);
    const displayName =
      profile?.displayName?.trim() || profile?.username?.trim() || cmd.userId;

    const playbackId = this.idGenerator.generate();
    const event: SoundpadPlayedEvent = {
      playbackId,
      channelId: cmd.channelId,
      sound: this.mapper.toRoomDto(sound, cmd.channelId),
      triggeredBy: {
        id: cmd.userId,
        displayName,
      },
      triggeredAtMs: nowMs,
    };

    this.realtime.emitToVoiceRoom(
      cmd.channelId,
      SOUNDPAD_WS_EVENTS.PLAYED,
      event,
    );

    return {
      playbackId,
      cooldownMs: this.cooldownMs,
    };
  }
}
