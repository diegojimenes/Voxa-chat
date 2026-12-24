import { z } from 'zod';

export const STICKER_SCOPES = ['all', 'official', 'mine'] as const;
export const stickerScopeSchema = z.enum(STICKER_SCOPES);
export type StickerScope = z.infer<typeof stickerScopeSchema>;

export const stickerListQuerySchema = z.object({
  scope: stickerScopeSchema.optional().default('all'),
});
export type StickerListQuery = z.infer<typeof stickerListQuerySchema>;

export const createStickerRequestSchema = z.object({
  mediaKey: z.string().trim().min(1, 'Informe a imagem da figurinha.'),
  label: z
    .string()
    .trim()
    .min(1, 'Informe um nome para a figurinha.')
    .max(40, 'O nome da figurinha deve ter no maximo 40 caracteres.'),
  packName: z
    .string()
    .trim()
    .min(1, 'O nome do pacote nao pode estar vazio.')
    .max(40, 'O nome do pacote deve ter no maximo 40 caracteres.')
    .optional(),
});
export type CreateStickerRequestDto = z.infer<typeof createStickerRequestSchema>;

export const stickerDtoSchema = z.object({
  id: z.string().uuid(),
  packSlug: z.string().min(1),
  packName: z.string().min(1),
  label: z.string().min(1).max(40),
  url: z.string().min(1),
  mediaKey: z.string().nullable(),
  ownerId: z.string().uuid().nullable(),
  isOfficial: z.boolean(),
  createdAt: z.string(),
});
export type StickerDto = z.infer<typeof stickerDtoSchema>;

export const stickerPackDtoSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  isOfficial: z.boolean(),
  stickers: z.array(stickerDtoSchema),
});
export type StickerPackDto = z.infer<typeof stickerPackDtoSchema>;

export const stickerListResponseSchema = z.object({
  packs: z.array(stickerPackDtoSchema),
  items: z.array(stickerDtoSchema),
});
export type StickerListResponseDto = z.infer<typeof stickerListResponseSchema>;

export const createStickerResponseSchema = z.object({
  sticker: stickerDtoSchema,
});
export type CreateStickerResponseDto = z.infer<typeof createStickerResponseSchema>;
