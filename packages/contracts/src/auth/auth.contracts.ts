import { z } from 'zod';
import {
  connectionSourceSchema,
  connectionStatusSchema,
} from '../connections/connection-status.js';

export const USERNAME_REGEX = /^[a-z0-9_]+$/;
export const USER_BIO_MAX_LENGTH = 220;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'O @username deve ter pelo menos 3 caracteres.')
  .max(24, 'O @username deve ter no maximo 24 caracteres.')
  .regex(USERNAME_REGEX, 'Use apenas letras minusculas, numeros e underline (_).');

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'O nome de exibicao deve ter pelo menos 2 caracteres.')
  .max(50, 'O nome de exibicao deve ter no maximo 50 caracteres.');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Informe um e-mail valido.')
  .max(120, 'E-mail muito longo.');

export const passwordSchema = z
  .string()
  .min(8, 'A senha deve ter pelo menos 8 caracteres.')
  .max(128, 'A senha deve ter no maximo 128 caracteres.');

export const avatarUrlSchema = z
  .string()
  .trim()
  .max(500, 'URL do avatar muito longa.')
  .refine((val) => {
    if (val.startsWith('/api/v1/media/')) {
      return !val.includes('..') && !val.includes('\0');
    }
    try {
      const parsed = new URL(val);
      if (parsed.protocol !== 'https:') return false;
      if (parsed.username !== '' || parsed.password !== '') return false;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host.endsWith('.localhost') ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host === '[::1]'
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }, 'Avatar deve ser uma URL HTTPS valida ou caminho de midia interno (/api/v1/media/...).');

export const registerRequestSchema = z.object({
  inviteCode: z.string().trim().min(20, 'Informe um código de convite válido.').max(128),
  username: usernameSchema,
  displayName: displayNameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterRequestDto = z.infer<typeof registerRequestSchema>;

export const createInvitationRequestSchema = z.object({
  count: z.coerce.number().int().min(1).max(20).default(1),
});
export type CreateInvitationRequestDto = z.infer<typeof createInvitationRequestSchema>;

export const createInvitationResponseSchema = z.object({
  codes: z.array(z.string().min(20)),
});
export type CreateInvitationResponseDto = z.infer<typeof createInvitationResponseSchema>;

export const invitationQuotaResponseSchema = z.object({
  createdCount: z.number().int().min(0).max(4),
  remainingCount: z.number().int().min(0).max(4),
});
export type InvitationQuotaResponseDto = z.infer<typeof invitationQuotaResponseSchema>;

export const createPersonalInvitationResponseSchema = invitationQuotaResponseSchema.extend({
  code: z.string().min(20),
});
export type CreatePersonalInvitationResponseDto = z.infer<typeof createPersonalInvitationResponseSchema>;

export const loginRequestSchema = z.object({
  identifier: z.string().trim().min(1, 'Informe e-mail ou @username.').max(120),
  password: z.string().min(1, 'Informe sua senha.').max(128),
});
export type LoginRequestDto = z.infer<typeof loginRequestSchema>;

export const userBioSchema = z
  .string()
  .trim()
  .max(USER_BIO_MAX_LENGTH, `A bio deve ter no maximo ${USER_BIO_MAX_LENGTH} caracteres.`)
  .transform((val) => (val.length > 0 ? val : null));

export const updateProfileRequestSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    avatarUrl: avatarUrlSchema.nullable().optional(),
    bio: z.union([userBioSchema, z.null()]).optional(),
  })
  .refine(
    (data) =>
      data.displayName !== undefined ||
      data.avatarUrl !== undefined ||
      data.bio !== undefined,
    { message: 'Informe ao menos um campo para atualizar.' },
  );
export type UpdateProfileRequestDto = z.infer<typeof updateProfileRequestSchema>;

export const searchUsersQuerySchema = z.object({
  q: z.string().trim().min(2, 'Digite pelo menos 2 caracteres para buscar.').max(64),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});
export type SearchUsersQueryDto = z.infer<typeof searchUsersQuerySchema>;

export const publicUserDtoSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  online: z.boolean(),
  bio: z.string().nullable().optional(),
  followersCount: z.number().int().min(0).optional(),
  followingCount: z.number().int().min(0).optional(),
  connectionsCount: z.number().int().min(0).optional(),
  isFollowing: z.boolean().optional(),
});
export type PublicUserDto = z.infer<typeof publicUserDtoSchema>;

export const followUserParamsSchema = z.object({
  userId: z.string().uuid('ID de usuario invalido.'),
});
export type FollowUserParamsDto = z.infer<typeof followUserParamsSchema>;

export const followUserResponseSchema = z.object({
  userId: z.string().uuid(),
  following: z.boolean(),
  followersCount: z.number().int().min(0),
  followingCount: z.number().int().min(0),
  actorFollowingCount: z.number().int().min(0).optional(),
});
export type FollowUserResponseDto = z.infer<typeof followUserResponseSchema>;

export const userSuggestionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(8),
});
export type UserSuggestionsQueryDto = z.infer<typeof userSuggestionsQuerySchema>;

export const publicProfileRelationshipSchema = z.object({
  isSelf: z.boolean(),
  isFollowing: z.boolean(),
  isFollowedBy: z.boolean(),
  connectionStatus: connectionStatusSchema,
  connectionId: z.string().uuid().nullable(),
  connectionSource: connectionSourceSchema.nullable(),
  dmConversationId: z.string().uuid().nullable(),
});
export type PublicProfileRelationshipDto = z.infer<typeof publicProfileRelationshipSchema>;

export const publicUserProfileResponseSchema = z.object({
  user: publicUserDtoSchema.extend({
    bio: z.string().nullable(),
    createdAt: z.string(),
    followersCount: z.number().int().min(0),
    followingCount: z.number().int().min(0),
    connectionsCount: z.number().int().min(0),
  }),
  relationship: publicProfileRelationshipSchema,
});
export type PublicUserProfileResponseDto = z.infer<typeof publicUserProfileResponseSchema>;

export const userDtoSchema = publicUserDtoSchema.extend({
  email: z.string().email(),
  createdAt: z.string(),
});
export type UserDto = z.infer<typeof userDtoSchema>;

export const authResponseSchema = z.object({
  accessToken: z.string(),
  user: userDtoSchema,
});
export type AuthResponseDto = z.infer<typeof authResponseSchema>;

export const meResponseSchema = z.object({
  user: userDtoSchema,
});
export type MeResponseDto = z.infer<typeof meResponseSchema>;

export const searchUsersResponseSchema = z.object({
  items: z.array(publicUserDtoSchema),
});
export type SearchUsersResponseDto = z.infer<typeof searchUsersResponseSchema>;

export const presenceUpdateEventSchema = z.object({
  userId: z.string().uuid(),
  online: z.boolean(),
});
export type PresenceUpdateEventDto = z.infer<typeof presenceUpdateEventSchema>;

export const PRESENCE_WS_EVENTS = {
  UPDATE: 'presence:update',
} as const;
