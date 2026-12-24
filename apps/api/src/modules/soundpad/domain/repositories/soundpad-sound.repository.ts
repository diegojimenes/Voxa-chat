import type { SoundpadSound } from '../entities/soundpad-sound.entity';

export const SOUNDPAD_SOUND_REPOSITORY = Symbol('SOUNDPAD_SOUND_REPOSITORY');

export interface SoundpadSoundRepository {
  listOfficial(): Promise<SoundpadSound[]>;
  listByOwner(ownerId: string): Promise<SoundpadSound[]>;
  countByOwner(ownerId: string): Promise<number>;
  findById(soundId: string): Promise<SoundpadSound | null>;
  create(sound: SoundpadSound): Promise<SoundpadSound>;
  deleteById(soundId: string): Promise<boolean>;
}
