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
  UseGuards,
} from '@nestjs/common';
import {
  connectionIdParamsSchema,
  requestConnectionBodySchema,
  type ConnectionActionResponseDto,
  type ConnectionIdParamsDto,
  type ConnectionListResponseDto,
  type RequestConnectionBodyDto,
} from '@voxa/contracts';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { AcceptConnectionUseCase } from '../application/use-cases/accept-connection.use-case';
import { DeclineConnectionUseCase } from '../application/use-cases/decline-connection.use-case';
import { ListConnectionsUseCase } from '../application/use-cases/list-connections.use-case';
import { RemoveConnectionUseCase } from '../application/use-cases/remove-connection.use-case';
import { RequestConnectionUseCase } from '../application/use-cases/request-connection.use-case';

@Controller('connections')
@UseGuards(JwtAuthGuard)
export class ConnectionsController {
  constructor(
    @Inject(ListConnectionsUseCase)
    private readonly listConnections: ListConnectionsUseCase,
    @Inject(RequestConnectionUseCase)
    private readonly requestConnection: RequestConnectionUseCase,
    @Inject(AcceptConnectionUseCase)
    private readonly acceptConnection: AcceptConnectionUseCase,
    @Inject(DeclineConnectionUseCase)
    private readonly declineConnection: DeclineConnectionUseCase,
    @Inject(RemoveConnectionUseCase)
    private readonly removeConnection: RemoveConnectionUseCase,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ConnectionListResponseDto> {
    return this.listConnections.execute(user.userId);
  }

  @Post('request')
  @HttpCode(HttpStatus.OK)
  async request(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(requestConnectionBodySchema))
    body: RequestConnectionBodyDto,
  ): Promise<ConnectionActionResponseDto> {
    return this.requestConnection.execute(user.userId, body.targetUserId);
  }

  @Post(':connectionId/accept')
  @HttpCode(HttpStatus.OK)
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(connectionIdParamsSchema))
    params: ConnectionIdParamsDto,
  ): Promise<ConnectionActionResponseDto> {
    return this.acceptConnection.execute(user.userId, params.connectionId);
  }

  @Post(':connectionId/decline')
  @HttpCode(HttpStatus.OK)
  async decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(connectionIdParamsSchema))
    params: ConnectionIdParamsDto,
  ): Promise<ConnectionActionResponseDto> {
    return this.declineConnection.execute(user.userId, params.connectionId);
  }

  @Delete(':connectionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param(new ZodValidationPipe(connectionIdParamsSchema))
    params: ConnectionIdParamsDto,
  ): Promise<void> {
    await this.removeConnection.execute(user.userId, params.connectionId);
  }
}
