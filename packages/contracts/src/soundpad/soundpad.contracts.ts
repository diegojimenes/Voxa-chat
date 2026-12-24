import { z } from 'zod';

export const SOUNDPAD_MAX_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const SOUNDPAD_MAX_DURATION_MS = 10_000; // 10 segundos
export const SOUNDPAD_LABEL_MAX_LENGTH = 32;
export const SOUNDPAD_EMOJI_MAX_LENGTH = 16;
export const SOUNDPAD_COOLDOWN_DEFAULT_MS = 1800;
export const SOUNDPAD_MAX_SOUNDS_PER_USER = 32;

export const SOUNDPAD_ALLOWED_MIME_TYPES = [
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/webm',
] as const;

export const soundpadMimeTypeSchema = z.enum(SOUNDPAD_ALLOWED_MIME_TYPES);
export type SoundpadMimeType = z.infer<typeof soundpadMimeTypeSchema>;

export const SOUNDPAD_SCOPES = ['all', 'official', 'mine'] as const;
export const soundpadScopeSchema = z.enum(SOUNDPAD_SCOPES);
export type SoundpadScope = z.infer<typeof soundpadScopeSchema>;

export const soundpadListQuerySchema = z.object({
  scope: soundpadScopeSchema.optional().default('all'),
});
export type SoundpadListQuery = z.infer<typeof soundpadListQuerySchema>;

export const createSoundpadSoundMetadataSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Informe um nome para o som.')
    .max(
      SOUNDPAD_LABEL_MAX_LENGTH,
      `O nome do som deve ter no máximo ${SOUNDPAD_LABEL_MAX_LENGTH} caracteres.`,
    ),
  emoji: z
    .string()
    .trim()
    .max(
      SOUNDPAD_EMOJI_MAX_LENGTH,
      `O ícone do som deve ter no máximo ${SOUNDPAD_EMOJI_MAX_LENGTH} caracteres.`,
    )
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});
export type CreateSoundpadSoundMetadata = z.infer<
  typeof createSoundpadSoundMetadataSchema
>;

export const soundpadSoundDtoSchema = z.object({
  id: z.string().uuid(),
  label: z.string().min(1).max(SOUNDPAD_LABEL_MAX_LENGTH),
  emoji: z.string().nullable(),
  mimeType: soundpadMimeTypeSchema,
  sizeBytes: z.number().int().positive().max(SOUNDPAD_MAX_SIZE_BYTES),
  durationMs: z.number().int().positive().max(SOUNDPAD_MAX_DURATION_MS),
  audioUrl: z.string().min(1),
  ownerId: z.string().uuid().nullable(),
  isOfficial: z.boolean(),
  createdAt: z.string(),
});
export type SoundpadSoundDto = z.infer<typeof soundpadSoundDtoSchema>;

export const soundpadListResponseSchema = z.object({
  items: z.array(soundpadSoundDtoSchema),
  officialCount: z.number().int().nonnegative(),
  personalCount: z.number().int().nonnegative(),
  maxPersonalSounds: z.number().int().positive(),
  cooldownMs: z.number().int().positive(),
});
export type SoundpadListResponseDto = z.infer<typeof soundpadListResponseSchema>;

export const createSoundpadSoundResponseSchema = z.object({
  sound: soundpadSoundDtoSchema,
});
export type CreateSoundpadSoundResponseDto = z.infer<
  typeof createSoundpadSoundResponseSchema
>;

export const SOUNDPAD_WS_EVENTS = {
  PLAY: 'soundpad:play',
  PLAYED: 'soundpad:played',
} as const;

export const soundpadPlayPayloadSchema = z.object({
  channelId: z.string().uuid('ID do canal inválido.'),
  soundId: z.string().uuid('ID do som inválido.'),
});
export type SoundpadPlayPayload = z.infer<typeof soundpadPlayPayloadSchema>;

export const soundpadTriggeredBySchema = z.object({
  id: z.string().uuid(),
  displayName: z.string().min(1),
});
export type SoundpadTriggeredByDto = z.infer<typeof soundpadTriggeredBySchema>;

export const soundpadPlayAckDataSchema = z.object({
  playbackId: z.string().uuid(),
  cooldownMs: z.number().int().positive(),
});
export type SoundpadPlayAckData = z.infer<typeof soundpadPlayAckDataSchema>;

export const soundpadPlayedEventSchema = z.object({
  playbackId: z.string().uuid(),
  channelId: z.string().uuid(),
  sound: soundpadSoundDtoSchema,
  triggeredBy: soundpadTriggeredBySchema,
  triggeredAtMs: z.number().int().nonnegative(),
});
export type SoundpadPlayedEvent = z.infer<typeof soundpadPlayedEventSchema>;
