import type {
  ConnectionSource,
  ConnectionStatus,
  DmBlockReason,
} from '@voxa/contracts';
import type { UserConnection } from '../entities/user-connection.entity';

export const DM_CONNECTION_GATE_PORT = Symbol('DM_CONNECTION_GATE_PORT');

export interface DmConnectionUiState {
  connectionStatus: ConnectionStatus;
  connectionId: string | null;
  connectionSource: ConnectionSource | null;
  canSendMessage: boolean;
  dmBlockReason: DmBlockReason | null;
}

export interface DmConnectionGatePort {
  getDmStateForPair(
    viewerUserId: string,
    peerUserId: string,
    viewerSentCount: number,
  ): Promise<DmConnectionUiState>;
  findConnectionSync(userAId: string, userBId: string): UserConnection | null;
  createDmRequestPendingSync(input: {
    id: string;
    senderId: string;
    recipientId: string;
    nowIso: string;
  }): UserConnection;
  emitConnectionUpdated(connection: UserConnection): void;
}
