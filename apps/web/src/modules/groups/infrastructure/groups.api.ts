import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';
import type {
  CreateGroupRequestDto,
  GroupDetailsResponseDto,
  GroupListResponseDto,
  GroupMembersResponseDto,
  JoinGroupRequestDto,
  RegenerateInviteResponseDto,
  UpdateGroupRequestDto,
  UpdateMemberRestrictionRequestDto,
} from '../domain/groups.types';
import type { MediaUploadResponseDto } from '@voxa/contracts';

export class GroupsApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  list(): Promise<GroupListResponseDto> {
    return this.client.get<GroupListResponseDto>('/groups');
  }

  create(input: CreateGroupRequestDto): Promise<GroupDetailsResponseDto> {
    return this.client.post<GroupDetailsResponseDto>('/groups', input);
  }

  join(input: JoinGroupRequestDto): Promise<GroupDetailsResponseDto> {
    return this.client.post<GroupDetailsResponseDto>('/groups/join', input);
  }

  details(groupId: string): Promise<GroupDetailsResponseDto> {
    return this.client.get<GroupDetailsResponseDto>(`/groups/${groupId}`);
  }

  members(groupId: string): Promise<GroupMembersResponseDto> {
    return this.client.get<GroupMembersResponseDto>(`/groups/${groupId}/members`);
  }

  leave(groupId: string): Promise<void> {
    return this.client.delete<void>(`/groups/${groupId}/leave`);
  }

  regenerateInvite(groupId: string): Promise<RegenerateInviteResponseDto> {
    return this.client.post<RegenerateInviteResponseDto>(
      `/groups/${groupId}/invite/regenerate`,
    );
  }

  update(groupId: string, input: UpdateGroupRequestDto): Promise<GroupDetailsResponseDto> {
    return this.client.patch<GroupDetailsResponseDto>(`/groups/${groupId}`, input);
  }

  removeMember(groupId: string, memberId: string): Promise<void> {
    return this.client.delete<void>(`/groups/${groupId}/members/${memberId}`);
  }

  setRestriction(groupId: string, memberId: string, input: UpdateMemberRestrictionRequestDto): Promise<void> {
    return this.client.patch<void>(`/groups/${groupId}/members/${memberId}/restriction`, input);
  }

  uploadSpaceImage(file: File): Promise<MediaUploadResponseDto> {
    const form = new FormData();
    form.append('file', file);
    form.append('purpose', 'space');
    return this.client.upload<MediaUploadResponseDto>('/media/upload', form);
  }
}

export const groupsApi = new GroupsApi();
