export const REALTIME_EMITTER_PORT = Symbol('REALTIME_EMITTER_PORT');

export interface EmitToVoiceRoomOptions {
  excludeSocketId?: string;
}

export interface RealtimeEmitterPort {
  emitToUser(userId: string, event: string, payload: unknown): void;
  emitToSocket(socketId: string, event: string, payload: unknown): void;
  emitToGroup(groupId: string, event: string, payload: unknown): void;
  emitToChannel(channelId: string, event: string, payload: unknown): void;
  emitToVoiceRoom(
    channelId: string,
    event: string,
    payload: unknown,
    options?: EmitToVoiceRoomOptions,
  ): void;
  emitToAllAuthenticated(event: string, payload: unknown): void;
  joinSocketToRoom(socketId: string, room: string): void;
  leaveSocketFromRoom(socketId: string, room: string): void;
  joinUserSocketsToRoom(userId: string, room: string): void;
  leaveUserSocketsFromRoom(userId: string, room: string): void;
  disconnectUserSockets(userId: string): void;
}
