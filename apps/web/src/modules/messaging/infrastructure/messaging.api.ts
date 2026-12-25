import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type {
  ChannelMessageDto,
  ChannelMessageResponseDto,
  CursorPage,
  DirectConversationListResponseDto,
  DirectConversationResponseDto,
  DirectMessageDto,
  DirectMessageResponseDto,
  MessageAttachmentInputDto,
  MessageReactionsResponseDto,
} from '../domain/messaging.types';

export class MessagingApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  listChannelMessages(
    channelId: string,
    cursor?: string | null,
    limit = 30,
  ): Promise<CursorPage<ChannelMessageDto>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return this.client.get<CursorPage<ChannelMessageDto>>(
      `/channels/${channelId}/messages?${params.toString()}`,
    );
  }

  sendChannelMessage(
    channelId: string,
    content: string,
    attachment?: MessageAttachmentInputDto,
  ): Promise<ChannelMessageResponseDto> {
    const body = attachment ? { content, attachment } : { content };
    return this.client.post<ChannelMessageResponseDto>(
      `/channels/${channelId}/messages`,
      body,
    );
  }

  editChannelMessage(
    channelId: string,
    messageId: string,
    content: string,
  ): Promise<ChannelMessageResponseDto> {
    return this.client.patch<ChannelMessageResponseDto>(
      `/channels/${channelId}/messages/${messageId}`,
      { content },
    );
  }

  openDirectConversation(
    targetUserId: string,
  ): Promise<DirectConversationResponseDto> {
    return this.client.post<DirectConversationResponseDto>('/dms', {
      targetUserId,
    });
  }

  listDirectConversations(): Promise<DirectConversationListResponseDto> {
    return this.client.get<DirectConversationListResponseDto>('/dms');
  }

  listDirectMessages(
    conversationId: string,
    cursor?: string | null,
    limit = 30,
  ): Promise<CursorPage<DirectMessageDto>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    return this.client.get<CursorPage<DirectMessageDto>>(
      `/dms/${conversationId}/messages?${params.toString()}`,
    );
  }

  sendDirectMessage(
    conversationId: string,
    content: string,
    attachment?: MessageAttachmentInputDto,
  ): Promise<DirectMessageResponseDto> {
    const body = attachment ? { content, attachment } : { content };
    return this.client.post<DirectMessageResponseDto>(
      `/dms/${conversationId}/messages`,
      body,
    );
  }

  editDirectMessage(
    conversationId: string,
    messageId: string,
    content: string,
  ): Promise<DirectMessageResponseDto> {
    return this.client.patch<DirectMessageResponseDto>(
      `/dms/${conversationId}/messages/${messageId}`,
      { content },
    );
  }

  toggleChannelReaction(channelId: string, messageId: string, emoji: string): Promise<MessageReactionsResponseDto> {
    return this.client.post<MessageReactionsResponseDto>(
      `/channels/${channelId}/messages/${messageId}/reactions`,
      { emoji },
    );
  }

  toggleDirectReaction(conversationId: string, messageId: string, emoji: string): Promise<MessageReactionsResponseDto> {
    return this.client.post<MessageReactionsResponseDto>(
      `/dms/${conversationId}/messages/${messageId}/reactions`,
      { emoji },
    );
  }
}

export const messagingApi = new MessagingApi();
