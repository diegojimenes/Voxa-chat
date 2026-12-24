export const CHANNEL_ACCESS_PORT = Symbol('CHANNEL_ACCESS_PORT');

export type ChannelType = 'TEXT' | 'VOICE';

export interface ChannelAccessInfo {
  id: string;
  groupId: string;
  name: string;
  type: ChannelType;
  maxParticipants: number | null;
}

export interface ChannelAccessPort {
  findChannelById(channelId: string): Promise<ChannelAccessInfo | null>;
  assertChannelAccess(
    channelId: string,
    userId: string,
    expectedType?: ChannelType,
  ): Promise<ChannelAccessInfo>;
}