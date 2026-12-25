import type { DirectConversation } from '../entities/direct-conversation.entity';
import type { DirectMessage } from '../entities/direct-message.entity';
import type { MessageCursor } from './channel-message.repository';

export const DIRECT_MESSAGE_REPOSITORY = Symbol('DIRECT_MESSAGE_REPOSITORY');

export interface DirectConversationWithLastMessage {
  conversation: DirectConversation;
  lastMessage: DirectMessage | null;
}

export interface DirectMessagePage {
  items: DirectMessage[];
  hasMore: boolean;
}

export interface DirectMessageRepository {
  findById(id: string): Promise<DirectMessage | null>;
  updateEdited(message: DirectMessage): Promise<boolean>;
  deleteById(id: string, senderId: string): Promise<boolean>;
  findConversationById(conversationId: string): Promise<DirectConversation | null>;
  findConversationByPair(user1: string, user2: string): Promise<DirectConversation | null>;
  findOrCreateConversationSync(
    candidate: DirectConversation,
  ): DirectConversationWithLastMessage;
  listConversationsForUser(
    userId: string,
  ): Promise<DirectConversationWithLastMessage[]>;
  countMessagesBySenderSync(conversationId: string, senderId: string): number;
  saveMessageAndTouchConversationSync(
    message: DirectMessage,
    lastMessageAt: string,
  ): void;
  listMessages(
    conversationId: string,
    cursor: MessageCursor | null,
    limit: number,
  ): Promise<DirectMessagePage>;
}
