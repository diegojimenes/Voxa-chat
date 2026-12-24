import {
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
  followUserParamsSchema,
  searchUsersQuerySchema,
  userSuggestionsQuerySchema,
  type FollowUserParamsDto,
  type FollowUserResponseDto,
  type SearchUsersQueryDto,
  type SearchUsersResponseDto,
  type UserSuggestionsQueryDto,
} from '@voxa/contracts';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { FollowUserUseCase } from '../application/use-cases/follow-user.use-case';
import { SearchUsersUseCase } from '../application/use-cases/search-users.use-case';
import { SuggestUsersUseCase } from '../application/use-cases/suggest-users.use-case';
import { UnfollowUserUseCase } from '../application/use-cases/unfollow-user.use-case';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    @Inject(SearchUsersUseCase)
    private readonly searchUsers: SearchUsersUseCase,
    @Inject(SuggestUsersUseCase)
    private readonly suggestUsers: SuggestUsersUseCase,
    @Inject(FollowUserUseCase)
    private readonly followUser: FollowUserUseCase,
    @Inject(UnfollowUserUseCase)
    private readonly unfollowUser: UnfollowUserUseCase,
  ) {}

  @Get('search')
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(searchUsersQuerySchema))
    query: SearchUsersQueryDto,
  ): Promise<SearchUsersResponseDto> {
    return this.searchUsers.execute(user.userId, query);
  }

  @Get('suggestions')
  async suggestions(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(userSuggestionsQuerySchema))
    query: UserSuggestionsQueryDto,
  ): Promise<SearchUsersResponseDto> {
    return this.suggestUsers.execute(user.userId, query);
  }

  @Post(':userId/follow')
  @HttpCode(HttpStatus.OK)
  async follow(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(followUserParamsSchema))
    params: FollowUserParamsDto,
  ): Promise<FollowUserResponseDto> {
    return this.followUser.execute(user.userId, params.userId);
  }

  @Delete(':userId/follow')
  @HttpCode(HttpStatus.OK)
  async unfollow(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(followUserParamsSchema))
    params: FollowUserParamsDto,
  ): Promise<FollowUserResponseDto> {
    return this.unfollowUser.execute(user.userId, params.userId);
  }
}
