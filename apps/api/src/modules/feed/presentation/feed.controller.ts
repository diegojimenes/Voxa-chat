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
  FEED_POST_MAX_LENGTH,
  cursorPaginationQuerySchema,
  deletePostParamsSchema,
  type CreatePostResponseDto,
  type CursorPage,
  type CursorPaginationQuery,
  type DeletePostParamsDto,
  type PostDto,
  type PostLikeResponseDto,
} from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { CreatePostUseCase } from '../application/use-cases/create-post.use-case';
import { DeletePostUseCase } from '../application/use-cases/delete-post.use-case';
import { LikePostUseCase } from '../application/use-cases/like-post.use-case';
import { ListFeedPostsUseCase } from '../application/use-cases/list-feed-posts.use-case';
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
});

type CreatePostBodyShape = z.infer<typeof createPostBodyShapeSchema>;

@Controller('feed/posts')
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
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema))
    query: CursorPaginationQuery,
  ): Promise<CursorPage<PostDto>> {
    return this.listFeedPosts.execute(
      user.userId,
      query.cursor,
      query.limit ?? 20,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPostBodyShapeSchema))
    body: CreatePostBodyShape,
  ): Promise<CreatePostResponseDto> {
    return this.createPost.execute(user.userId, body);
  }

  @Delete(':postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
  ): Promise<void> {
    await this.deletePost.execute(user.userId, params.postId);
  }

  @Post(':postId/like')
  @HttpCode(HttpStatus.OK)
  async like(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
  ): Promise<PostLikeResponseDto> {
    return this.likePost.execute(user.userId, params.postId);
  }

  @Delete(':postId/like')
  @HttpCode(HttpStatus.OK)
  async unlike(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(deletePostParamsSchema))
    params: DeletePostParamsDto,
  ): Promise<PostLikeResponseDto> {
    return this.unlikePost.execute(user.userId, params.postId);
  }
}
