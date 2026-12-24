import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  cursorPaginationQuerySchema,
  deleteCommentParamsSchema,
  deletePostParamsSchema,
  FEED_COMMENT_MAX_LENGTH,
  FEED_LINK_URL_MAX_LENGTH,
  FEED_POST_MAX_LENGTH,
  feedListQuerySchema,
  linkPreviewRequestSchema,
  userPostsParamsSchema,
  type CreateFeedCommentResponseDto,
  type CreatePostResponseDto,
  type CursorPage,
  type CursorPaginationQuery,
  type DeleteCommentParamsDto,
  type DeleteFeedCommentResponseDto,
  type DeletePostParamsDto,
  type FeedCommentDto,
  type FeedListQueryDto,
  type LinkPreviewRequestDto,
  type LinkPreviewResponseDto,
  type PostDto,
  type PostLikeResponseDto,
  type UserPostsParamsDto,
} from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { CreatePostCommentUseCase } from '../application/use-cases/create-post-comment.use-case';
import { CreatePostUseCase } from '../application/use-cases/create-post.use-case';
import { DeletePostCommentUseCase } from '../application/use-cases/delete-post-comment.use-case';
import { DeletePostUseCase } from '../application/use-cases/delete-post.use-case';
import { LikePostUseCase } from '../application/use-cases/like-post.use-case';
import { ListFeedPostsUseCase } from '../application/use-cases/list-feed-posts.use-case';
import { ListPostCommentsUseCase } from '../application/use-cases/list-post-comments.use-case';
import { ListUserPostsUseCase } from '../application/use-cases/list-user-posts.use-case';
import { PreviewLinkUseCase } from '../application/use-cases/preview-link.use-case';
import { UnlikePostUseCase } from '../application/use-cases/unlike-post.use-case';

const createPostBodyShapeSchema = z.object({
  content: z
    .string()
    .transform((val) => val.trim())
    .refine(
      (val) => val.length <= FEED_POST_MAX_LENGTH,
      `O texto do post deve ter no maximo ${FEED_POST_MAX_LENGTH} caracteres.`,
    )
    .optional(),
  mediaKey: z.string().trim().max(255).optional(),
  linkUrl: z
    .string()
    .trim()
    .max(FEED_LINK_URL_MAX_LENGTH)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});
type CreatePostBodyShape = z.infer<typeof createPostBodyShapeSchema>;

const createCommentBodyShapeSchema = z.object({
  content: z
    .string()
    .transform((val) => val.trim())
    .refine(
      (val) => val.length <= FEED_COMMENT_MAX_LENGTH,
      `O comentario deve ter no maximo ${FEED_COMMENT_MAX_LENGTH} caracteres.`,
    )
    .optional(),
  stickerId: z.string().uuid('ID de figurinha invalido.').optional(),
});
type CreateCommentBodyShape = z.infer<typeof createCommentBodyShapeSchema>;

@Controller('feed')
@UseGuards(JwtAuthGuard)
export class FeedController {
  constructor(
    @Inject(ListFeedPostsUseCase)
    private readonly listFeedPosts: ListFeedPostsUseCase,
    @Inject(CreatePostUseCase)
    private readonly createPost: CreatePostUseCase,
    @Inject(DeletePostUseCase)
    private readonly deletePost: DeletePostUseCase,
    @Inject(LikePostUseCase)
    private readonly likePost: LikePostUseCase,
    @Inject(UnlikePostUseCase)
    private readonly unlikePost: UnlikePostUseCase,
    @Inject(PreviewLinkUseCase)
    private readonly previewLink: PreviewLinkUseCase,
    @Inject(ListPostCommentsUseCase)
    private readonly listComments: ListPostCommentsUseCase,
    @Inject(CreatePostCommentUseCase)
    private readonly createComment: CreatePostCommentUseCase,
    @Inject(DeletePostCommentUseCase)
    private readonly deleteComment: DeletePostCommentUseCase,
    @Inject(ListUserPostsUseCase)
    private readonly listUserPosts: ListUserPostsUseCase,
  ) {}

  @Get('posts')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(feedListQuerySchema))
    query: FeedListQueryDto,
  ): Promise<CursorPage<PostDto>> {
    return this.listFeedPosts.execute(
      user.userId,
      query.cursor,
      query.limit ?? 20,
      query.scope ?? 'following',
    );
  }

  @Get('users/:userId/posts')
  async listByUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(userPostsParamsSchema))
    params: UserPostsParamsDto,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema))
    query: CursorPaginationQuery,
  ): Promise<CursorPage<PostDto>> {
    return this.listUserPosts.execute(
      params.userId,
      user.userId,
      query.cursor,
      query.limit ?? 20,
    );
  }

  @Post('posts')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPostBodyShapeSchema))
    body: CreatePostBodyShape,
  ): Promise<CreatePostResponseDto> {
    return this.createPost.execute(user.userId, body);
  }

  @Post('link-preview')
  @HttpCode(HttpStatus.OK)
  async getLinkPreview(
    @Body(new ZodValidationPipe(linkPreviewRequestSchema))
    body: LinkPreviewRequestDto,
  ): Promise<LinkPreviewResponseDto> {
    return this.previewLink.execute(body.url);
  }

  @Delete('posts/:postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
  ): Promise<void> {
    await this.deletePost.execute(user.userId, params.postId);
  }

  @Post('posts/:postId/like')
  @HttpCode(HttpStatus.OK)
  async like(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
  ): Promise<PostLikeResponseDto> {
    return this.likePost.execute(user.userId, params.postId);
  }

  @Delete('posts/:postId/like')
  @HttpCode(HttpStatus.OK)
  async unlike(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
  ): Promise<PostLikeResponseDto> {
    return this.unlikePost.execute(user.userId, params.postId);
  }

  @Get('posts/:postId/comments')
  async getComments(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema))
    query: CursorPaginationQuery,
  ): Promise<CursorPage<FeedCommentDto>> {
    return this.listComments.execute(
      user.userId,
      params.postId,
      query.cursor,
      query.limit ?? 20,
    );
  }

  @Post('posts/:postId/comments')
  @HttpCode(HttpStatus.CREATED)
  async addComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
    @Body(new ZodValidationPipe(createCommentBodyShapeSchema))
    body: CreateCommentBodyShape,
  ): Promise<CreateFeedCommentResponseDto> {
    return this.createComment.execute(user.userId, params.postId, body);
  }

  @Delete('posts/:postId/comments/:commentId')
  @HttpCode(HttpStatus.OK)
  async removeComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deleteCommentParamsSchema))
    params: DeleteCommentParamsDto,
  ): Promise<DeleteFeedCommentResponseDto> {
    return this.deleteComment.execute(user.userId, params.postId, params.commentId);
  }
}
