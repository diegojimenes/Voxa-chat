export const MUSIC_ROOM_PRESENCE_PORT = Symbol('MUSIC_ROOM_PRESENCE_PORT');

export interface MusicRoomPresencePort {
  isUserInRoom(channelId: string, userId: string): boolean;
}
