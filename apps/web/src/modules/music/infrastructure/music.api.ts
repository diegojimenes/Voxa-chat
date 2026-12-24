import type { MusicRoomStateDto, MusicSearchResponse } from '@voxa/contracts';
import { apiClient } from '../../../shared/infrastructure/http/api-client';

export const musicApi = {
  search(channelId: string, query: string, signal?: AbortSignal): Promise<MusicSearchResponse> {
    const params = new URLSearchParams({ channelId, q: query });
    return apiClient.get<MusicSearchResponse>(`/music/search?${params.toString()}`, signal);
  },

  getState(channelId: string, signal?: AbortSignal): Promise<MusicRoomStateDto> {
    return apiClient.get<MusicRoomStateDto>(`/music/channels/${channelId}/state`, signal);
  },
};
