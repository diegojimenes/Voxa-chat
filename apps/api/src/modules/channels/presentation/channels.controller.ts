import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  createChannelRequestSchema,
  type ChannelListResponseDto,
  type ChannelResponseDto,
  type CreateChannelRequestDto,
} from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { CreateChannelUseCase } from '../application/use-cases/create-channel.use-case';
import { ListGroupChannelsUseCase } from '../application/use-cases/list-group-channels.use-case';

const groupIdParamSchema = z.string().uuid('ID do grupo invalido.');

@Controller('groups/:groupId/channels')
@UseGuards(JwtAuthGuard)
export class ChannelsController {
  constructor(
    @Inject(CreateChannelUseCase)
    private readonly createChannel: CreateChannelUseCase,
    @Inject(ListGroupChannelsUseCase)
    private readonly listGroupChannels: ListGroupChannelsUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
    @Body(new ZodValidationPipe(createChannelRequestSchema))
    body: CreateChannelRequestDto,
  ): Promise<ChannelResponseDto> {
    return this.createChannel.execute(user.userId, groupId, body);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ZodValidationPipe(groupIdParamSchema)) groupId: string,
  ): Promise<ChannelListResponseDto> {
    return this.listGroupChannels.execute(user.userId, groupId);
  }
}
