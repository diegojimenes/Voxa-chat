import { z } from 'zod';

export const CONNECTION_STATUSES = [
  'NONE',
  'PENDING_SENT',
  'PENDING_RECEIVED',
  'CONNECTED',
] as const;
export const connectionStatusSchema = z.enum(CONNECTION_STATUSES);
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>;

export const connectionRecordStateSchema = z.enum(['PENDING', 'ACCEPTED', 'DECLINED']);
export type ConnectionRecordState = z.infer<typeof connectionRecordStateSchema>;

export const connectionSourceSchema = z.enum(['CONNECTION', 'DM_REQUEST']);
export type ConnectionSource = z.infer<typeof connectionSourceSchema>;
