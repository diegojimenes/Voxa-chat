export const VOICE_ROOM_LIFECYCLE_PORT = Symbol('VOICE_ROOM_LIFECYCLE_PORT');

export type VoiceRoomEmptyReason = 'left' | 'disconnect' | 'replaced' | 'stale_timeout';

export interface VoiceRoomEmptyEvent {
  channelId: string;
  reason: VoiceRoomEmptyReason;
}

export type VoiceRoomEmptyListener = (
  event: VoiceRoomEmptyEvent,
) => void | Promise<void>;

export interface VoiceRoomLifecyclePort {
  subscribeToRoomEmpty(listener: VoiceRoomEmptyListener): () => void;
  notifyRoomEmpty(event: VoiceRoomEmptyEvent): void;
}
