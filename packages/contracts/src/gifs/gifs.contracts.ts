import { z } from 'zod';

export const GIF_PROVIDERS = ['local', 'tenor', 'giphy'] as const;
export const gifProviderTypeSchema = z.enum(GIF_PROVIDERS);
export type GifProviderType = z.infer<typeof gifProviderTypeSchema>;

export const gifSearchQuerySchema = z.object({
  q: z.string().trim().max(80).optional().default(''),
  limit: z.coerce.number().int().min(1).max(30).optional().default(20),
});
export type GifSearchQuery = z.infer<typeof gifSearchQuerySchema>;

export const gifItemDtoSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: z.string().min(1),
  previewUrl: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  provider: gifProviderTypeSchema,
});
export type GifItemDto = z.infer<typeof gifItemDtoSchema>;

export const gifSearchResponseSchema = z.object({
  provider: gifProviderTypeSchema,
  query: z.string(),
  items: z.array(gifItemDtoSchema),
});
export type GifSearchResponseDto = z.infer<typeof gifSearchResponseSchema>;
