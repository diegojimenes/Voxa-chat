import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import {
  searchUsersQuerySchema,
  type SearchUsersQueryDto,
  type SearchUsersResponseDto,
} from '@voxa/contracts';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { SearchUsersUseCase } from '../application/use-cases/search-users.use-case';

@Controller('users')
export class UsersController {
  constructor(
    @Inject(SearchUsersUseCase)
    private readonly searchUsers: SearchUsersUseCase,
  ) {}

  @Get('search')
  @UseGuards(JwtAuthGuard)
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(searchUsersQuerySchema))
    query: SearchUsersQueryDto,
  ): Promise<SearchUsersResponseDto> {
    return this.searchUsers.execute(user.userId, query);
  }
}
