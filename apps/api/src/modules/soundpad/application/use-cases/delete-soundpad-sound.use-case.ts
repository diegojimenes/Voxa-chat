import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { SoundpadAudioStoragePort } from '../../domain/ports/soundpad-audio-storage.port';
import type { SoundpadSoundRepository } from '../../domain/repositories/soundpad-sound.repository';

export class DeleteSoundpadSoundUseCase {
  constructor(
    private readonly repository: SoundpadSoundRepository,
    private readonly storage: SoundpadAudioStoragePort,
  ) {}

  async execute(userId: string, soundId: string): Promise<void> {
    const sound = await this.repository.findById(soundId);
    if (!sound) {
      throw new DomainError('SOUNDPAD_SOUND_NOT_FOUND', 'Som não encontrado.');
    }

    if (!sound.canBeDeletedBy(userId)) {
      throw new DomainError(
        'FORBIDDEN',
        sound.isOfficial
          ? 'Sons oficiais do Zunir não podem ser excluídos.'
          : 'Você só pode excluir seus próprios sons.',
      );
    }

    await this.repository.deleteById(sound.id);
    if (sound.storageKey) {
      await this.storage.delete(sound.storageKey).catch(() => undefined);
    }
  }
}
