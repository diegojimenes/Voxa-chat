import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type {
  ChannelListResponseDto,
  ChannelResponseDto,
  CreateChannelRequestDto,
  UpdateChannelRequestDto,
} from '../domain/channels.types';

export class ChannelsApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  listByGroup(groupId: string): Promise<ChannelListResponseDto> {
    return this.client.get<ChannelListResponseDto>(`/groups/${groupId}/channels`);
  }

  create(groupId: string, input: CreateChannelRequestDto): Promise<ChannelResponseDto> {
    return this.client.post<ChannelResponseDto>(`/groups/${groupId}/channels`, input);
  }

  rename(groupId: string, channelId: string, input: UpdateChannelRequestDto): Promise<ChannelResponseDto> {
    return this.client.patch<ChannelResponseDto>(`/groups/${groupId}/channels/${channelId}`, input);
  }
}

export const channelsApi = new ChannelsApi();
