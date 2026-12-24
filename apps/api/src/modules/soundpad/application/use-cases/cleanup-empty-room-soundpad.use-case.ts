import type { SoundpadCooldownPort } from '../../domain/ports/soundpad-cooldown.port';

export class CleanupEmptyRoomSoundpadUseCase {
  constructor(private readonly cooldown: SoundpadCooldownPort) {}

  execute(channelId: string): void {
    this.cooldown.clearRoom(channelId);
  }
}
