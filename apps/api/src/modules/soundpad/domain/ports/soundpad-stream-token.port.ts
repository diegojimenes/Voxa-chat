export const SOUNDPAD_STREAM_TOKEN_PORT = Symbol('SOUNDPAD_STREAM_TOKEN_PORT');

export type SoundpadTokenScope = 'room' | 'owner';

export interface VerifiedSoundpadToken {
  scope: SoundpadTokenScope;
  soundId: string;
  channelId?: string;
  ownerId?: string;
  exp: number;
}

export interface SoundpadStreamTokenPort {
  signRoomToken(input: { soundId: string; channelId: string }): {
    token: string;
    expiresAtMs: number;
  };
  signOwnerToken(input: { soundId: string; ownerId: string }): {
    token: string;
    expiresAtMs: number;
  };
  verify(token: string, expectedSoundId: string): VerifiedSoundpadToken;
}
