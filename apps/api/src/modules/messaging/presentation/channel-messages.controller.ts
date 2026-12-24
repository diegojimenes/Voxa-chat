import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  cursorPaginationQuerySchema,
  sendChannelMessageRequestSchema,
  type ChannelMessageDto,
  type ChannelMessageResponseDto,
  type CursorPage,
  type CursorPaginationQuery,
  type SendChannelMessageRequestDto,
} from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { ListChannelMessagesUseCase } from '../application/use-cases/list-channel-messages.use-case';
import { SendChannelMessageUseCase } from '../application/use-cases/send-channel-message.use-case';
import { DeleteChannelMessageUseCase } from '../application/use-cases/delete-channel-message.use-case';

const channelIdParamSchema = z.string().uuid('ID do canal invalido.');

@Controller('channels/:channelId/messages')
@UseGuards(JwtAuthGuard)
export class ChannelMessagesController {
  constructor(
    @Inject(ListChannelMessagesUseCase)
    private readonly listChannelMessages: ListChannelMessagesUseCase,
    @Inject(SendChannelMessageUseCase)
    private readonly sendChannelMessage: SendChannelMessageUseCase,
    @Inject(DeleteChannelMessageUseCase)
    private readonly deleteChannelMessage: DeleteChannelMessageUseCase,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('channelId', new ZodValidationPipe(channelIdParamSchema)) channelId: string,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema))
    query: CursorPaginationQuery,
  ): Promise<CursorPage<ChannelMessageDto>> {
    return this.listChannelMessages.execute(
      user.userId,
      channelId,
      query.cursor,
      query.limit ?? 30,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('channelId', new ZodValidationPipe(channelIdParamSchema)) channelId: string,
    @Body(new ZodValidationPipe(sendChannelMessageRequestSchema))
    body: SendChannelMessageRequestDto,
  ): Promise<ChannelMessageResponseDto> {
    const result = await this.sendChannelMessage.execute(user.userId, {
      channelId,
      content: body.content,
      attachment: body.attachment,
    });
    return { message: result.message };
  }

  @Delete(':messageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('channelId', new ZodValidationPipe(channelIdParamSchema)) channelId: string,
    @Param('messageId', new ZodValidationPipe(z.string().uuid('ID da mensagem invalido.'))) messageId: string,
  ): Promise<void> {
    await this.deleteChannelMessage.execute(user.userId, channelId, messageId);
  }
}
