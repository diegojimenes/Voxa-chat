import { z } from 'zod';
import { publicUserDtoSchema } from '../auth/auth.contracts.js';
import {
  CONNECTION_STATUSES,
  connectionRecordStateSchema,
  connectionSourceSchema,
  connectionStatusSchema,
  type ConnectionRecordState,
  type ConnectionSource,
  type ConnectionStatus,
} from './connection-status.js';

export {
  CONNECTION_STATUSES,
  connectionRecordStateSchema,
  connectionSourceSchema,
  connectionStatusSchema,
  type ConnectionRecordState,
  type ConnectionSource,
  type ConnectionStatus,
};

export const requestConnectionBodySchema = z.object({
  targetUserId: z.string().uuid('ID de usuario invalido.'),
});
export type RequestConnectionBodyDto = z.infer<typeof requestConnectionBodySchema>;

export const connectionIdParamsSchema = z.object({
  connectionId: z.string().uuid('ID de conexao invalido.'),
});
export type ConnectionIdParamsDto = z.infer<typeof connectionIdParamsSchema>;

export const connectionDtoSchema = z.object({
  id: z.string().uuid(),
  peer: publicUserDtoSchema,
  requesterId: z.string().uuid(),
  status: connectionRecordStateSchema,
  viewerStatus: connectionStatusSchema,
  source: connectionSourceSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  acceptedAt: z.string().nullable(),
});
export type ConnectionDto = z.infer<typeof connectionDtoSchema>;

export const connectionActionResponseSchema = z.object({
  connection: connectionDtoSchema,
});
export type ConnectionActionResponseDto = z.infer<typeof connectionActionResponseSchema>;

export const connectionListResponseSchema = z.object({
  connected: z.array(connectionDtoSchema),
  incomingPending: z.array(connectionDtoSchema),
  outgoingPending: z.array(connectionDtoSchema),
});
export type ConnectionListResponseDto = z.infer<typeof connectionListResponseSchema>;

export const CONNECTION_WS_EVENTS = {
  UPDATED: 'connection:updated',
} as const;

export const wsConnectionUpdatedEventSchema = z.object({
  connectionId: z.string().uuid(),
  peerUserId: z.string().uuid(),
  viewerStatus: connectionStatusSchema,
  recordStatus: connectionRecordStateSchema.nullable(),
  source: connectionSourceSchema.nullable(),
  requesterId: z.string().uuid().nullable(),
  updatedAt: z.string(),
});
export type WsConnectionUpdatedEvent = z.infer<typeof wsConnectionUpdatedEventSchema>;
