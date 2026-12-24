export const SOUNDPAD_COOLDOWN_PORT = Symbol('SOUNDPAD_COOLDOWN_PORT');

export type SoundpadCooldownDecision =
  | { allowed: true }
  | { allowed: false; retryAfterMs: number };

export interface SoundpadCooldownPort {
  tryAcquire(
    channelId: string,
    userId: string,
    nowMs: number,
    cooldownMs: number,
  ): SoundpadCooldownDecision;
  clearRoom(channelId: string): void;
}
