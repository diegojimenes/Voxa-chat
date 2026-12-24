import type { SoundpadListResponseDto, SoundpadScope } from '@voxa/contracts';
import type { SoundpadSoundRepository } from '../../domain/repositories/soundpad-sound.repository';
import type { SoundpadDtoMapper } from '../services/soundpad-dto.mapper';

export class ListSoundpadSoundsUseCase {
  constructor(
    private readonly repository: SoundpadSoundRepository,
    private readonly mapper: SoundpadDtoMapper,
    private readonly maxPersonalSounds: number,
    private readonly cooldownMs: number,
  ) {}

  async execute(
    userId: string,
    scope: SoundpadScope = 'all',
  ): Promise<SoundpadListResponseDto> {
    const [official, personal] = await Promise.all([
      this.repository.listOfficial(),
      this.repository.listByOwner(userId),
    ]);

    const selected =
      scope === 'official'
        ? official
        : scope === 'mine'
          ? personal
          : [...personal, ...official];

    return {
      items: selected.map((sound) => this.mapper.toOwnerDto(sound)),
      officialCount: official.length,
      personalCount: personal.length,
      maxPersonalSounds: this.maxPersonalSounds,
      cooldownMs: this.cooldownMs,
    };
  }
}
