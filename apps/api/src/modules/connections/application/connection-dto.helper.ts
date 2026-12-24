import {
  CONNECTION_WS_EVENTS,
  type ConnectionDto,
  type PublicUserDto,
  type WsConnectionUpdatedEvent,
} from '@voxa/contracts';
import type { RealtimeEmitterPort } from '../../../shared/domain/ports/realtime-emitter.port';
import type { UserConnection } from '../domain/entities/user-connection.entity';

export function toConnectionDto(
  connection: UserConnection,
  viewerUserId: string,
  peer: PublicUserDto,
): ConnectionDto {
  return {
    id: connection.id,
    peer,
    requesterId: connection.requesterId,
    status: connection.status,
    viewerStatus: connection.getViewerStatus(viewerUserId),
    source: connection.source,
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt,
    acceptedAt: connection.acceptedAt,
  };
}

export function emitConnectionUpdatedEvent(
  realtime: RealtimeEmitterPort,
  connection: UserConnection,
): void {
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

  realtime.emitToUser(connection.userAId, CONNECTION_WS_EVENTS.UPDATED, payloadA);
  realtime.emitToUser(connection.userBId, CONNECTION_WS_EVENTS.UPDATED, payloadB);
}

export function emitConnectionRemovedEvent(
  realtime: RealtimeEmitterPort,
  connection: UserConnection,
  nowIso: string,
): void {
  const payloadA: WsConnectionUpdatedEvent = {
    connectionId: connection.id,
    peerUserId: connection.userBId,
    viewerStatus: 'NONE',
    recordStatus: null,
    source: null,
    requesterId: null,
    updatedAt: nowIso,
  };
  const payloadB: WsConnectionUpdatedEvent = {
    connectionId: connection.id,
    peerUserId: connection.userAId,
    viewerStatus: 'NONE',
    recordStatus: null,
    source: null,
    requesterId: null,
    updatedAt: nowIso,
  };

  realtime.emitToUser(connection.userAId, CONNECTION_WS_EVENTS.UPDATED, payloadA);
  realtime.emitToUser(connection.userBId, CONNECTION_WS_EVENTS.UPDATED, payloadB);
}
