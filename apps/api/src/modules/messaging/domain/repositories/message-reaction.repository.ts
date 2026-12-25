import type { MessageReactionSummaryDto } from '@voxa/contracts';

export type ReactionMessageType = 'CHANNEL' | 'DM';

export const MESSAGE_REACTION_REPOSITORY = Symbol('MESSAGE_REACTION_REPOSITORY');

export interface MessageReactionRepository {
  toggle(
    messageType: ReactionMessageType,
    messageId: string,
    userId: string,
    emoji: string,
    createdAt: string,
  ): Promise<MessageReactionSummaryDto[]>;
  listForMessages(
    messageType: ReactionMessageType,
    messageIds: string[],
    userId: string,
  ): Promise<Map<string, MessageReactionSummaryDto[]>>;
}
