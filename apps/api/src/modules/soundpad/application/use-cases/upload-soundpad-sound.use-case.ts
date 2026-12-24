import type {
  CreateSoundpadSoundMetadata,
  CreateSoundpadSoundResponseDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import { SoundpadSound } from '../../domain/entities/soundpad-sound.entity';
import type { SoundpadAudioStoragePort } from '../../domain/ports/soundpad-audio-storage.port';
import type { SoundpadAudioValidatorPort } from '../../domain/ports/soundpad-audio-validator.port';
import type { SoundpadSoundRepository } from '../../domain/repositories/soundpad-sound.repository';
import type { SoundpadDtoMapper } from '../services/soundpad-dto.mapper';

export interface UploadSoundpadFileInput {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
  size?: number;
}

export class UploadSoundpadSoundUseCase {
  constructor(
    private readonly repository: SoundpadSoundRepository,
    private readonly validator: SoundpadAudioValidatorPort,
    private readonly storage: SoundpadAudioStoragePort,
    private readonly mapper: SoundpadDtoMapper,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly maxPersonalSounds: number,
  ) {}

  async execute(
    userId: string,
    file: UploadSoundpadFileInput | undefined,
    metadata: CreateSoundpadSoundMetadata,
  ): Promise<CreateSoundpadSoundResponseDto> {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Envie um arquivo de áudio válido.');
    }

    const currentCount = await this.repository.countByOwner(userId);
    if (currentCount >= this.maxPersonalSounds) {
      throw new DomainError(
        'SOUNDPAD_LIMIT_REACHED',
        `Você atingiu o limite de ${this.maxPersonalSounds} sons pessoais.`,
        { maxPersonalSounds: this.maxPersonalSounds },
      );
    }

    const validated = this.validator.validate(file.buffer);
    const id = this.idGenerator.generate();
    const storageKey = `soundpad/${userId}/${id}.${validated.extension}`;

    const sound = SoundpadSound.create({
      id,
      ownerId: userId,
      label: metadata.label,
      emoji: metadata.emoji ?? null,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      durationMs: validated.durationMs,
      storageKey,
      builtinAsset: null,
      createdAt: this.clock.nowIso(),
    });

    await this.storage.save({
      storageKey,
      buffer: file.buffer,
      mimeType: validated.mimeType,
    });

    try {
      await this.repository.create(sound);
    } catch (error) {
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }

    return {
      sound: this.mapper.toOwnerDto(sound),
    };
  }
}
