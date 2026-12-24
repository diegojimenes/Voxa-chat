export const PRESENCE_READER_PORT = Symbol('PRESENCE_READER_PORT');

export interface PresenceReaderPort {
  isOnline(userId: string): boolean;
  getOnlineUserIds(): string[];
}
