import { Inject, Injectable } from '@nestjs/common';
import {
  CONNECTION_WS_EVENTS,
  type WsConnectionUpdatedEvent,
} from '@voxa/contracts';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../../../shared/domain/ports/realtime-emitter.port';
import { UserConnection } from '../../domain/entities/user-connection.entity';
import type {
  DmConnectionGatePort,
  DmConnectionUiState,
} from '../../domain/ports/dm-connection-gate.port';
import {
  USER_CONNECTION_REPOSITORY,
  type UserConnectionRepository,
} from '../../domain/repositories/user-connection.repository';

@Injectable()
export class DmConnectionGateAdapter implements DmConnectionGatePort {
  constructor(
    @Inject(USER_CONNECTION_REPOSITORY)
    private readonly connections: UserConnectionRepository,
    @Inject(REALTIME_EMITTER_PORT)
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async getDmStateForPair(
    viewerUserId: string,
    peerUserId: string,
    viewerSentCount: number,
  ): Promise<DmConnectionUiState> {
    const record = await this.connections.findByPair(viewerUserId, peerUserId);
    if (!record) {
      return {
        connectionStatus: 'NONE',
        connectionId: null,
        connectionSource: null,
        canSendMessage: true,
        dmBlockReason: null,
      };
    }

    const viewerStatus = record.getViewerStatus(viewerUserId);
    if (record.status === 'ACCEPTED') {
      return {
        connectionStatus: 'CONNECTED',
        connectionId: record.id,
        connectionSource: record.source,
        canSendMessage: true,
        dmBlockReason: null,
      };
    }

    if (record.status === 'DECLINED') {
      return {
        connectionStatus: 'NONE',
        connectionId: record.id,
        connectionSource: record.source,
        canSendMessage: false,
        dmBlockReason: 'DECLINED',
      };
    }

    // status === 'PENDING'
    if (record.requesterId === viewerUserId) {
      const canSendFirst =
        record.source === 'CONNECTION' && viewerSentCount === 0;
      return {
        connectionStatus: viewerStatus,
        connectionId: record.id,
        connectionSource: record.source,
        canSendMessage: canSendFirst,
        dmBlockReason: canSendFirst ? null : 'PENDING_ACCEPTANCE',
      };
    }

    return {
      connectionStatus: viewerStatus,
      connectionId: record.id,
      connectionSource: record.source,
      canSendMessage: false,
      dmBlockReason: 'NEED_ACCEPTANCE_TO_REPLY',
    };
  }

  findConnectionSync(userAId: string, userBId: string): UserConnection | null {
    return this.connections.findByPairSync(userAId, userBId);
  }

  createDmRequestPendingSync(input: {
    id: string;
    senderId: string;
    recipientId: string;
    nowIso: string;
  }): UserConnection {
    const connection = UserConnection.createPending({
      id: input.id,
      requesterId: input.senderId,
      targetUserId: input.recipientId,
      source: 'DM_REQUEST',
      nowIso: input.nowIso,
    });
    this.connections.saveSync(connection);
    return connection;
  }

  emitConnectionUpdated(connection: UserConnection): void {
    const payloadA: WsConnectionUpdatedEvent = {
      connectionId: connection.id,
      peerUserId: connection.userBId,
      viewerStatus: connection.getViewerStatus(connection.userAId),
      recordStatus: connection.status,
      source: connection.source,
      requesterId: connection.requesterId,
      updatedAt: connection.updatedAt,
    };
    const payloadB: WsConnectionUpdatedEvent = {
      connectionId: connection.id,
      peerUserId: connection.userAId,
      viewerStatus: connection.getViewerStatus(connection.userBId),
      recordStatus: connection.status,
      source: connection.source,
      requesterId: connection.requesterId,
      updatedAt: connection.updatedAt,
    };
    this.realtime.emitToUser(
      connection.userAId,
      CONNECTION_WS_EVENTS.UPDATED,
      payloadA,
    );
    this.realtime.emitToUser(
      connection.userBId,
      CONNECTION_WS_EVENTS.UPDATED,
      payloadB,
    );
  }
}
