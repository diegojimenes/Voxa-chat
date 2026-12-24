import { z } from 'zod';

export const MEDIA_PURPOSES = ['feed', 'chat', 'sticker', 'avatar', 'space'] as const;
export const mediaPurposeSchema = z.enum(MEDIA_PURPOSES);
export type MediaPurpose = z.infer<typeof mediaPurposeSchema>;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_STICKER_MIME_TYPES = [
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_MEDIA_SIZE_BYTES = MAX_IMAGE_SIZE_BYTES; // Retrocompat alias
export const MAX_GIF_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_STICKER_SIZE_BYTES = 1 * 1024 * 1024; // 1 MB

export const mediaMimeTypeSchema = z.enum(ALLOWED_MEDIA_MIME_TYPES);
export type MediaMimeType = z.infer<typeof mediaMimeTypeSchema>;

export const mediaUploadResponseSchema = z.object({
  mediaKey: z.string().min(1),
  url: z.string().min(1),
  mimeType: mediaMimeTypeSchema,
  sizeBytes: z.number().int().min(1).max(MAX_GIF_SIZE_BYTES),
  purpose: mediaPurposeSchema.optional(),
});
export type MediaUploadResponseDto = z.infer<typeof mediaUploadResponseSchema>;
