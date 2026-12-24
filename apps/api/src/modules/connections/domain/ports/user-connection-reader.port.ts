import type { ConnectionSource, ConnectionStatus } from '@voxa/contracts';

export const USER_CONNECTION_READER_PORT = Symbol('USER_CONNECTION_READER_PORT');

export interface UserConnectionRelationView {
  connectionId: string | null;
  status: ConnectionStatus;
  source: ConnectionSource | null;
}

export interface UserConnectionReaderPort {
  areConnected(userAId: string, userBId: string): Promise<boolean>;
  countAccepted(userId: string): Promise<number>;
  getRelationBetween(
    viewerUserId: string,
    targetUserId: string,
  ): Promise<UserConnectionRelationView>;
}
