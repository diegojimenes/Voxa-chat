import type { IceServersResponseDto, VoiceRoomStateDto } from '@voxa/contracts';
import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';

export class VoiceApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  getIceServers(): Promise<IceServersResponseDto> {
    return this.client.get<IceServersResponseDto>('/voice/ice-servers');
  }

  getVoiceState(channelId: string): Promise<VoiceRoomStateDto> {
    return this.client.get<VoiceRoomStateDto>(`/channels/${channelId}/voice-state`);
  }
}

export const voiceApi = new VoiceApi();
