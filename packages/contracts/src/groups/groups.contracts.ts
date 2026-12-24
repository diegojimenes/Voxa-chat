import { z } from 'zod';
import { publicUserDtoSchema } from '../auth/auth.contracts.js';
import { channelDtoSchema } from '../channels/channels.contracts.js';

export const groupRoleSchema = z.enum(['OWNER', 'MEMBER']);
export type GroupRole = z.infer<typeof groupRoleSchema>;

export const createGroupRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'O nome do grupo deve ter pelo menos 3 caracteres.')
    .max(60, 'O nome do grupo deve ter no maximo 60 caracteres.'),
  description: z
    .string()
    .trim()
    .max(200, 'A descricao do grupo deve ter no maximo 200 caracteres.')
    .optional(),
});
export type CreateGroupRequestDto = z.infer<typeof createGroupRequestSchema>;

export const updateGroupRequestSchema = z
  .object({
    name: z.string().trim().min(3).max(60).optional(),
    description: z.string().trim().max(200).nullable().optional(),
    avatarMediaKey: z.string().trim().min(1).max(300).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Informe ao menos uma configuracao.');
export type UpdateGroupRequestDto = z.infer<typeof updateGroupRequestSchema>;

export const updateMemberRestrictionRequestSchema = z.object({
  restricted: z.boolean(),
});
export type UpdateMemberRestrictionRequestDto = z.infer<
  typeof updateMemberRestrictionRequestSchema
>;

export const joinGroupRequestSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(4, 'Informe um codigo de convite valido.')
    .max(32, 'Codigo de convite invalido.'),
});
export type JoinGroupRequestDto = z.infer<typeof joinGroupRequestSchema>;

export const groupSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  inviteCode: z.string(),
  ownerId: z.string().uuid(),
  avatarUrl: z.string().nullable(),
  myRole: groupRoleSchema,
  memberCount: z.number().int().min(1),
  createdAt: z.string(),
});
export type GroupSummaryDto = z.infer<typeof groupSummaryDtoSchema>;

export const groupDetailsDtoSchema = groupSummaryDtoSchema.extend({
  channels: z.array(channelDtoSchema),
});
export type GroupDetailsDto = z.infer<typeof groupDetailsDtoSchema>;

export const groupMemberDtoSchema = z.object({
  user: publicUserDtoSchema,
  role: groupRoleSchema,
  joinedAt: z.string(),
  restricted: z.boolean(),
});
export type GroupMemberDto = z.infer<typeof groupMemberDtoSchema>;

export const groupDetailsResponseSchema = z.object({
  group: groupDetailsDtoSchema,
});
export type GroupDetailsResponseDto = z.infer<typeof groupDetailsResponseSchema>;

export const groupListResponseSchema = z.object({
  items: z.array(groupSummaryDtoSchema),
});
export type GroupListResponseDto = z.infer<typeof groupListResponseSchema>;

export const groupMembersResponseSchema = z.object({
  items: z.array(groupMemberDtoSchema),
});
export type GroupMembersResponseDto = z.infer<typeof groupMembersResponseSchema>;

export const regenerateInviteResponseSchema = z.object({
  inviteCode: z.string(),
});
export type RegenerateInviteResponseDto = z.infer<typeof regenerateInviteResponseSchema>;

export const memberActionResponseSchema = z.object({ ok: z.literal(true) });
export type MemberActionResponseDto = z.infer<typeof memberActionResponseSchema>;
