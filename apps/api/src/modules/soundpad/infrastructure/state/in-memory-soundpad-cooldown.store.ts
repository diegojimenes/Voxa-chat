import { Injectable } from '@nestjs/common';
import type {
  SoundpadCooldownDecision,
  SoundpadCooldownPort,
} from '../../domain/ports/soundpad-cooldown.port';

@Injectable()
export class InMemorySoundpadCooldownStore implements SoundpadCooldownPort {
  private readonly roomCooldowns = new Map<string, Map<string, number>>();

  tryAcquire(
    channelId: string,
    userId: string,
    nowMs: number,
    cooldownMs: number,
  ): SoundpadCooldownDecision {
    let users = this.roomCooldowns.get(channelId);
    if (!users) {
      users = new Map<string, number>();
      this.roomCooldowns.set(channelId, users);
    }

    const lastAt = users.get(userId);
    if (lastAt !== undefined) {
      const elapsed = nowMs - lastAt;
      if (elapsed < cooldownMs) {
        return {
          allowed: false,
          retryAfterMs: Math.max(1, Math.ceil(cooldownMs - elapsed)),
        };
      }
    }

    users.set(userId, nowMs);
    return { allowed: true };
  }

  clearRoom(channelId: string): void {
    this.roomCooldowns.delete(channelId);
  }
}
