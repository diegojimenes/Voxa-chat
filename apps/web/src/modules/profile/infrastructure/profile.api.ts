import type {
  ConnectionActionResponseDto,
  ConnectionListResponseDto,
  FollowUserResponseDto,
  PublicUserProfileResponseDto,
} from '@voxa/contracts';
import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';

export class ProfileApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  getProfile(username: string): Promise<PublicUserProfileResponseDto> {
    return this.client.get<PublicUserProfileResponseDto>(
      `/users/profile/${encodeURIComponent(username)}`,
    );
  }

  followUser(userId: string): Promise<FollowUserResponseDto> {
    return this.client.post<FollowUserResponseDto>(`/users/${userId}/follow`);
  }

  unfollowUser(userId: string): Promise<FollowUserResponseDto> {
    return this.client.delete<FollowUserResponseDto>(`/users/${userId}/follow`);
  }

  listConnections(): Promise<ConnectionListResponseDto> {
    return this.client.get<ConnectionListResponseDto>('/connections');
  }

  requestConnection(targetUserId: string): Promise<ConnectionActionResponseDto> {
    return this.client.post<ConnectionActionResponseDto>('/connections/request', {
      targetUserId,
    });
  }

  acceptConnection(connectionId: string): Promise<ConnectionActionResponseDto> {
    return this.client.post<ConnectionActionResponseDto>(
      `/connections/${connectionId}/accept`,
    );
  }

  declineConnection(connectionId: string): Promise<ConnectionActionResponseDto> {
    return this.client.post<ConnectionActionResponseDto>(
      `/connections/${connectionId}/decline`,
    );
  }

  removeConnection(connectionId: string): Promise<void> {
    return this.client.delete<void>(`/connections/${connectionId}`);
  }
}

export const profileApi = new ProfileApi();
