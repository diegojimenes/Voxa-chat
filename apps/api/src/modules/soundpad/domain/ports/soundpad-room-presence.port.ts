export const SOUNDPAD_ROOM_PRESENCE_PORT = Symbol('SOUNDPAD_ROOM_PRESENCE_PORT');

export interface SoundpadRoomPresencePort {
  isUserInRoom(channelId: string, userId: string): boolean;
  hasActiveParticipants?(channelId: string): boolean;
}
