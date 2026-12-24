import { z } from 'zod';
import { publicUserDtoSchema } from '../auth/auth.contracts.js';

export const FEED_POST_MAX_LENGTH = 1000;

export const createPostRequestSchema = z
  .object({
    content: z
      .string()
      .transform((val) => val.trim())
      .refine(
        (val) => val.length <= FEED_POST_MAX_LENGTH,
        `O texto do post deve ter no maximo ${FEED_POST_MAX_LENGTH} caracteres.`,
      )
      .optional(),
    mediaKey: z.string().trim().min(1).max(255).optional(),
  })
  .refine(
    (data) => {
      const hasContent = typeof data.content === 'string' && data.content.length > 0;
      const hasMedia = typeof data.mediaKey === 'string' && data.mediaKey.length > 0;
      return hasContent || hasMedia;
    },
    { message: 'O post precisa ter texto, imagem ou ambos.' },
  );
export type CreatePostRequestDto = z.infer<typeof createPostRequestSchema>;

export const deletePostParamsSchema = z.object({
  postId: z.string().uuid('ID de post invalido.'),
});
export type DeletePostParamsDto = z.infer<typeof deletePostParamsSchema>;

/**
 * Contract for DELETE /api/v1/feed/posts/:postId
 * - Success: 204 No Content (author only)
 * - Non-author: 403 FORBIDDEN
 * - Not found: 404 POST_NOT_FOUND
 */
export const FEED_ROUTES = {
  LIST_POSTS: '/feed/posts',
  CREATE_POST: '/feed/posts',
  DELETE_POST: '/feed/posts/:postId',
  LIKE_POST: '/feed/posts/:postId/like',
  UNLIKE_POST: '/feed/posts/:postId/like',
} as const;

export const postDtoSchema = z.object({
  id: z.string().uuid(),
  author: publicUserDtoSchema,
  content: z.string().nullable(),
  imageUrl: z.string().nullable(),
  likesCount: z.number().int().min(0),
  likedByMe: z.boolean(),
  createdAt: z.string(),
});
export type PostDto = z.infer<typeof postDtoSchema>;

export const createPostResponseSchema = z.object({
  post: postDtoSchema,
});
export type CreatePostResponseDto = z.infer<typeof createPostResponseSchema>;

export const postLikeResponseSchema = z.object({
  postId: z.string().uuid(),
  likesCount: z.number().int().min(0),
  likedByMe: z.boolean(),
});
export type PostLikeResponseDto = z.infer<typeof postLikeResponseSchema>;
