import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  loginRequestSchema,
  registerRequestSchema,
  updateProfileRequestSchema,
  type AuthResponseDto,
  type LoginRequestDto,
  type MeResponseDto,
  type RegisterRequestDto,
  type UpdateProfileRequestDto,
  createInvitationRequestSchema,
  type CreateInvitationRequestDto,
  type CreateInvitationResponseDto,
  type CreatePersonalInvitationResponseDto,
  type InvitationQuotaResponseDto,
} from '@voxa/contracts';
import { timingSafeEqual } from 'node:crypto';
import { ENV_CONFIG, type EnvConfig } from '../../../shared/infrastructure/config/env.config';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { GetCurrentUserUseCase } from '../application/use-cases/get-current-user.use-case';
import { LoginUserUseCase } from '../application/use-cases/login-user.use-case';
import { LogoutUserUseCase } from '../application/use-cases/logout-user.use-case';
import { RegisterUserUseCase } from '../application/use-cases/register-user.use-case';
import { UpdateProfileUseCase } from '../application/use-cases/update-profile.use-case';
import { CreateInvitationsUseCase } from '../application/use-cases/create-invitations.use-case';
import { ManagePersonalInvitationsUseCase } from '../application/use-cases/manage-personal-invitations.use-case';
import { DomainError } from '../../../shared/domain/errors/domain.error';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(RegisterUserUseCase)
    private readonly registerUser: RegisterUserUseCase,
    @Inject(LoginUserUseCase)
    private readonly loginUser: LoginUserUseCase,
    @Inject(LogoutUserUseCase)
    private readonly logoutUser: LogoutUserUseCase,
    @Inject(GetCurrentUserUseCase)
    private readonly getCurrentUser: GetCurrentUserUseCase,
    @Inject(UpdateProfileUseCase)
    private readonly updateProfile: UpdateProfileUseCase,
    @Inject(CreateInvitationsUseCase)
    private readonly createInvitations: CreateInvitationsUseCase,
    @Inject(ManagePersonalInvitationsUseCase)
    private readonly personalInvitations: ManagePersonalInvitationsUseCase,
    @Inject(ENV_CONFIG)
    private readonly env: EnvConfig,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema))
    body: RegisterRequestDto,
  ): Promise<AuthResponseDto> {
    return this.registerUser.execute(body);
  }

  @Post('invitations')
  @HttpCode(HttpStatus.CREATED)
  async createInvitationCodes(
    @Headers('x-invite-admin-secret') secret: string | undefined,
    @Body(new ZodValidationPipe(createInvitationRequestSchema)) body: CreateInvitationRequestDto,
  ): Promise<CreateInvitationResponseDto> {
    const expected = this.env.INVITE_ADMIN_SECRET;
    const supplied = secret ?? '';
    const valid = Boolean(expected) && Buffer.byteLength(expected!) === Buffer.byteLength(supplied)
      && timingSafeEqual(Buffer.from(expected!), Buffer.from(supplied));
    if (!valid) throw new DomainError('UNAUTHORIZED', 'Autorização administrativa inválida.');
    return this.createInvitations.execute(body);
  }

  @Get('invitations/mine')
  @UseGuards(JwtAuthGuard)
  async getMyInvitationQuota(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InvitationQuotaResponseDto> {
    return this.personalInvitations.getQuota(user.userId);
  }

  @Post('invitations/mine')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async createMyInvitation(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CreatePersonalInvitationResponseDto> {
    return this.personalInvitations.createOne(user.userId);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema))
    body: LoginRequestDto,
  ): Promise<AuthResponseDto> {
    return this.loginUser.execute(body);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.logoutUser.execute(user.userId, { jti: user.jti, exp: user.exp });
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: AuthenticatedUser): Promise<MeResponseDto> {
    return this.getCurrentUser.execute(user.userId);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  async patchMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileRequestSchema))
    body: UpdateProfileRequestDto,
  ): Promise<MeResponseDto> {
    return this.updateProfile.execute(user.userId, body);
  }
}
