import type { ChannelMessage } from '../entities/channel-message.entity';

export const CHANNEL_MESSAGE_REPOSITORY = Symbol('CHANNEL_MESSAGE_REPOSITORY');

export interface MessageCursor {
  createdAt: string;
  id: string;
}

export interface ChannelMessagePage {
  items: ChannelMessage[];
  hasMore: boolean;
}

export interface ChannelMessageRepository {
  save(message: ChannelMessage): Promise<void>;
  findById(id: string): Promise<ChannelMessage | null>;
  updateEdited(message: ChannelMessage): Promise<boolean>;
  deleteById(id: string, authorId: string): Promise<boolean>;
  listByChannel(
    channelId: string,
    cursor: MessageCursor | null,
    limit: number,
  ): Promise<ChannelMessagePage>;
}
