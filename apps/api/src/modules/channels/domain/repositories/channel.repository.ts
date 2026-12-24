import type { ChannelType } from '../../../../shared/domain/ports/channel-access.port';
import type { Channel } from '../entities/channel.entity';

export const CHANNEL_REPOSITORY = Symbol('CHANNEL_REPOSITORY');

export interface ChannelRepository {
  findById(channelId: string): Promise<Channel | null>;
  findByGroupAndNameAndType(
    groupId: string,
    name: string,
    type: ChannelType,
  ): Promise<Channel | null>;
  listByGroupId(groupId: string): Promise<Channel[]>;
  save(channel: Channel): Promise<void>;
  updateName?(channelId: string, name: string): Promise<boolean>;
}
