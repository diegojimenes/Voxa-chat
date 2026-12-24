import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  followUserParamsSchema,
  searchUsersQuerySchema,
  updateProfileRequestSchema,
  userSuggestionsQuerySchema,
  type FollowUserParamsDto,
  type FollowUserResponseDto,
  type MeResponseDto,
  type PublicUserProfileResponseDto,
  type SearchUsersQueryDto,
  type SearchUsersResponseDto,
  type UpdateProfileRequestDto,
  type UserSuggestionsQueryDto,
} from '@voxa/contracts';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { FollowUserUseCase } from '../application/use-cases/follow-user.use-case';
import { GetPublicProfileUseCase } from '../application/use-cases/get-public-profile.use-case';
import { SearchUsersUseCase } from '../application/use-cases/search-users.use-case';
import { SuggestUsersUseCase } from '../application/use-cases/suggest-users.use-case';
import { UnfollowUserUseCase } from '../application/use-cases/unfollow-user.use-case';
import { UpdateProfileUseCase } from '../application/use-cases/update-profile.use-case';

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
    @Inject(UpdateProfileUseCase)
    private readonly updateProfile: UpdateProfileUseCase,
    @Inject(GetPublicProfileUseCase)
    private readonly getPublicProfile: GetPublicProfileUseCase,
  ) {}

  @Patch('me')
  @HttpCode(HttpStatus.OK)
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileRequestSchema))
    body: UpdateProfileRequestDto,
  ): Promise<MeResponseDto> {
    return this.updateProfile.execute(user.userId, body);
  }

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

  @Get('profile/:username')
  async profile(
    @CurrentUser() user: AuthenticatedUser,
    @Param('username') username: string,
  ): Promise<PublicUserProfileResponseDto> {
    return this.getPublicProfile.execute(user.userId, username);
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
