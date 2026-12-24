import type {
  AuthResponseDto,
  CreatePersonalInvitationResponseDto,
  InvitationQuotaResponseDto,
  LoginRequestDto,
  MeResponseDto,
  RegisterRequestDto,
  SearchUsersResponseDto,
  UpdateProfileRequestDto,
} from '../domain/auth.types';
import { apiClient, type ApiClient } from '../../../shared/infrastructure/http/api-client';

export class AuthApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  register(input: RegisterRequestDto): Promise<AuthResponseDto> {
    return this.client.post<AuthResponseDto>('/auth/register', input);
  }

  login(input: LoginRequestDto): Promise<AuthResponseDto> {
    return this.client.post<AuthResponseDto>('/auth/login', input);
  }

  logout(): Promise<void> {
    return this.client.post<void>('/auth/logout');
  }

  me(): Promise<MeResponseDto> {
    return this.client.get<MeResponseDto>('/auth/me');
  }

  updateProfile(input: UpdateProfileRequestDto): Promise<MeResponseDto> {
    return this.client.patch<MeResponseDto>('/auth/me', input);
  }

  searchUsers(q: string, limit = 10): Promise<SearchUsersResponseDto> {
    const params = new URLSearchParams({ q, limit: String(limit) });
    return this.client.get<SearchUsersResponseDto>(`/users/search?${params.toString()}`);
  }

  getMyInvitationQuota(): Promise<InvitationQuotaResponseDto> {
    return this.client.get<InvitationQuotaResponseDto>('/auth/invitations/mine');
  }

  createMyInvitation(): Promise<CreatePersonalInvitationResponseDto> {
    return this.client.post<CreatePersonalInvitationResponseDto>('/auth/invitations/mine');
  }
}

export const authApi = new AuthApi();
