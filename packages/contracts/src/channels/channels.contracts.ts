import { z } from 'zod';

export const channelTypeSchema = z.enum(['TEXT', 'VOICE']);
export type ChannelType = z.infer<typeof channelTypeSchema>;

export const createChannelRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'O nome do canal deve ter pelo menos 2 caracteres.')
    .max(40, 'O nome do canal deve ter no maximo 40 caracteres.'),
  type: channelTypeSchema,
});
export type CreateChannelRequestDto = z.infer<typeof createChannelRequestSchema>;

export const updateChannelRequestSchema = z.object({
  name: z.string().trim().min(2).max(40),
});
export type UpdateChannelRequestDto = z.infer<typeof updateChannelRequestSchema>;

export const channelDtoSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  name: z.string(),
  type: channelTypeSchema,
  maxParticipants: z.number().int().nullable(),
  activeVoiceCount: z.number().int().min(0),
  createdAt: z.string(),
});
export type ChannelDto = z.infer<typeof channelDtoSchema>;

export const channelResponseSchema = z.object({
  channel: channelDtoSchema,
});
export type ChannelResponseDto = z.infer<typeof channelResponseSchema>;

export const channelListResponseSchema = z.object({
  items: z.array(channelDtoSchema),
});
export type ChannelListResponseDto = z.infer<typeof channelListResponseSchema>;
