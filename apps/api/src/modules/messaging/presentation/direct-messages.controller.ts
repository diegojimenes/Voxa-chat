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
  openDirectConversationRequestSchema,
  sendDirectMessageRequestSchema,
  type CursorPage,
  type CursorPaginationQuery,
  type DirectConversationListResponseDto,
  type DirectConversationResponseDto,
  type DirectMessageDto,
  type DirectMessageResponseDto,
  type OpenDirectConversationRequestDto,
  type SendDirectMessageRequestDto,
} from '@voxa/contracts';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { ListDirectConversationsUseCase } from '../application/use-cases/list-direct-conversations.use-case';
import { ListDirectMessagesUseCase } from '../application/use-cases/list-direct-messages.use-case';
import { OpenDirectConversationUseCase } from '../application/use-cases/open-direct-conversation.use-case';
import { SendDirectMessageUseCase } from '../application/use-cases/send-direct-message.use-case';
import { DeleteDirectMessageUseCase } from '../application/use-cases/delete-direct-message.use-case';

const conversationIdParamSchema = z.string().uuid('ID da conversa invalido.');

@Controller('dms')
@UseGuards(JwtAuthGuard)
export class DirectMessagesController {
  constructor(
    @Inject(OpenDirectConversationUseCase)
    private readonly openConversation: OpenDirectConversationUseCase,
    @Inject(ListDirectConversationsUseCase)
    private readonly listConversations: ListDirectConversationsUseCase,
    @Inject(ListDirectMessagesUseCase)
    private readonly listMessages: ListDirectMessagesUseCase,
    @Inject(SendDirectMessageUseCase)
    private readonly sendMessage: SendDirectMessageUseCase,
    @Inject(DeleteDirectMessageUseCase)
    private readonly deleteMessage: DeleteDirectMessageUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async open(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(openDirectConversationRequestSchema))
    body: OpenDirectConversationRequestDto,
  ): Promise<DirectConversationResponseDto> {
    return this.openConversation.execute(user.userId, body);
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DirectConversationListResponseDto> {
    return this.listConversations.execute(user.userId);
  }

  @Get(':conversationId/messages')
  async messages(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ZodValidationPipe(conversationIdParamSchema))
    conversationId: string,
    @Query(new ZodValidationPipe(cursorPaginationQuerySchema))
    query: CursorPaginationQuery,
  ): Promise<CursorPage<DirectMessageDto>> {
    return this.listMessages.execute(
      user.userId,
      conversationId,
      query.cursor,
      query.limit ?? 30,
    );
  }

  @Post(':conversationId/messages')
  @HttpCode(HttpStatus.CREATED)
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ZodValidationPipe(conversationIdParamSchema))
    conversationId: string,
    @Body(new ZodValidationPipe(sendDirectMessageRequestSchema))
    body: SendDirectMessageRequestDto,
  ): Promise<DirectMessageResponseDto> {
    const result = await this.sendMessage.execute(user.userId, {
      conversationId,
      content: body.content,
      attachment: body.attachment,
    });
    return { message: result.message };
  }

  @Delete(':conversationId/messages/:messageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conversationId', new ZodValidationPipe(conversationIdParamSchema)) conversationId: string,
    @Param('messageId', new ZodValidationPipe(z.string().uuid('ID da mensagem invalido.'))) messageId: string,
  ): Promise<void> {
    await this.deleteMessage.execute(user.userId, conversationId, messageId);
  }
}
