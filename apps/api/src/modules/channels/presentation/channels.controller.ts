import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  createChannelRequestSchema,
  updateChannelRequestSchema,
  type ChannelListResponseDto,
  type ChannelResponseDto,
  type CreateChannelRequestDto,
  type UpdateChannelRequestDto,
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
import { UpdateChannelNameUseCase } from '../application/use-cases/update-channel-name.use-case';

const groupIdParamSchema = z.string().uuid('ID do grupo invalido.');

@Controller('groups/:groupId/channels')
@UseGuards(JwtAuthGuard)
export class ChannelsController {
  constructor(
    @Inject(CreateChannelUseCase)
    private readonly createChannel: CreateChannelUseCase,
    @Inject(ListGroupChannelsUseCase)
    private readonly listGroupChannels: ListGroupChannelsUseCase,
    @Inject(UpdateChannelNameUseCase)
    private readonly updateChannelName: UpdateChannelNameUseCase,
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

  @Patch(':channelId')
  async rename(
    @CurrentUser() user: AuthenticatedUser,
    @Param('channelId', new ZodValidationPipe(z.string().uuid('ID do canal invalido.'))) channelId: string,
    @Body(new ZodValidationPipe(updateChannelRequestSchema)) body: UpdateChannelRequestDto,
  ): Promise<ChannelResponseDto> {
    return this.updateChannelName.execute(user.userId, channelId, body);
  }
}
