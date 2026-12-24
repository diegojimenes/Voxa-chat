import { z } from 'zod';
import { publicUserDtoSchema } from '../auth/auth.contracts.js';

export const FEED_POST_MAX_LENGTH = 1000;
export const FEED_COMMENT_MAX_LENGTH = 300;
export const FEED_LINK_URL_MAX_LENGTH = 2048;

export const FEED_SCOPES = ['following', 'explore'] as const;
export const feedScopeSchema = z.enum(FEED_SCOPES);
export type FeedScope = z.infer<typeof feedScopeSchema>;

export const feedListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  scope: feedScopeSchema.optional().default('following'),
});
export type FeedListQueryDto = z.infer<typeof feedListQuerySchema>;

export const postEmbedProviderSchema = z.enum(['youtube', 'spotify', 'reddit', 'link']);
export type PostEmbedProvider = z.infer<typeof postEmbedProviderSchema>;

export const postEmbedDtoSchema = z.object({
  provider: postEmbedProviderSchema,
  url: z.string().url(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  siteName: z.string().nullable(),
  videoId: z.string().nullable(),
  embedUrl: z.string().nullable(),
});
export type PostEmbedDto = z.infer<typeof postEmbedDtoSchema>;

export const linkPreviewRequestSchema = z.object({
  url: z.string().trim().min(1, 'Informe uma URL.').max(FEED_LINK_URL_MAX_LENGTH),
});
export type LinkPreviewRequestDto = z.infer<typeof linkPreviewRequestSchema>;

export const linkPreviewResponseSchema = z.object({
  embed: postEmbedDtoSchema,
});
export type LinkPreviewResponseDto = z.infer<typeof linkPreviewResponseSchema>;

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
    linkUrl: z
      .string()
      .trim()
      .max(FEED_LINK_URL_MAX_LENGTH)
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
  })
  .refine(
    (data) => {
      const hasContent = typeof data.content === 'string' && data.content.length > 0;
      const hasMedia = typeof data.mediaKey === 'string' && data.mediaKey.length > 0;
      const hasLink = typeof data.linkUrl === 'string' && data.linkUrl.length > 0;
      return hasContent || hasMedia || hasLink;
    },
    { message: 'O post precisa ter texto, imagem ou link.' },
  );
export type CreatePostRequestDto = z.infer<typeof createPostRequestSchema>;

export const deletePostParamsSchema = z.object({
  postId: z.string().uuid('ID de post invalido.'),
});
export type DeletePostParamsDto = z.infer<typeof deletePostParamsSchema>;

export const deleteCommentParamsSchema = z.object({
  postId: z.string().uuid('ID de post invalido.'),
  commentId: z.string().uuid('ID de comentario invalido.'),
});
export type DeleteCommentParamsDto = z.infer<typeof deleteCommentParamsSchema>;

export const userPostsParamsSchema = z.object({
  userId: z.string().uuid('ID de usuario invalido.'),
});
export type UserPostsParamsDto = z.infer<typeof userPostsParamsSchema>;

/**
 * Contract for Feed REST routes (/api/v1/feed/*)
 */
export const FEED_ROUTES = {
  LIST_POSTS: '/feed/posts',
  USER_POSTS: '/feed/users/:userId/posts',
  CREATE_POST: '/feed/posts',
  DELETE_POST: '/feed/posts/:postId',
  LIKE_POST: '/feed/posts/:postId/like',
  UNLIKE_POST: '/feed/posts/:postId/like',
  LINK_PREVIEW: '/feed/link-preview',
  LIST_COMMENTS: '/feed/posts/:postId/comments',
  CREATE_COMMENT: '/feed/posts/:postId/comments',
  DELETE_COMMENT: '/feed/posts/:postId/comments/:commentId',
} as const;

export const postDtoSchema = z.object({
  id: z.string().uuid(),
  author: publicUserDtoSchema,
  content: z.string().nullable(),
  imageUrl: z.string().nullable(),
  embed: postEmbedDtoSchema.nullable().default(null),
  likesCount: z.number().int().min(0),
  likedByMe: z.boolean(),
  commentsCount: z.number().int().min(0).default(0),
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

export const feedCommentStickerDtoSchema = z.object({
  stickerId: z.string().uuid().nullable(),
  url: z.string().min(1),
  label: z.string().nullable(),
});
export type FeedCommentStickerDto = z.infer<typeof feedCommentStickerDtoSchema>;

export const feedCommentDtoSchema = z.object({
  id: z.string().uuid(),
  postId: z.string().uuid(),
  author: publicUserDtoSchema,
  content: z.string(),
  sticker: feedCommentStickerDtoSchema.nullable(),
  createdAt: z.string(),
});
export type FeedCommentDto = z.infer<typeof feedCommentDtoSchema>;

export const createFeedCommentRequestSchema = z
  .object({
    content: z
      .string()
      .transform((val) => val.trim())
      .refine(
        (val) => val.length <= FEED_COMMENT_MAX_LENGTH,
        `O comentario deve ter no maximo ${FEED_COMMENT_MAX_LENGTH} caracteres.`,
      )
      .optional(),
    stickerId: z.string().uuid('ID de figurinha invalido.').optional(),
  })
  .refine(
    (data) => {
      const hasContent = typeof data.content === 'string' && data.content.length > 0;
      const hasSticker = typeof data.stickerId === 'string' && data.stickerId.length > 0;
      return hasContent || hasSticker;
    },
    { message: 'O comentario precisa ter texto, emoji ou figurinha.' },
  );
export type CreateFeedCommentRequestDto = z.infer<typeof createFeedCommentRequestSchema>;

export const createFeedCommentResponseSchema = z.object({
  comment: feedCommentDtoSchema,
  commentsCount: z.number().int().min(0),
});
export type CreateFeedCommentResponseDto = z.infer<typeof createFeedCommentResponseSchema>;

export const deleteFeedCommentResponseSchema = z.object({
  postId: z.string().uuid(),
  commentId: z.string().uuid(),
  commentsCount: z.number().int().min(0),
});
export type DeleteFeedCommentResponseDto = z.infer<typeof deleteFeedCommentResponseSchema>;
