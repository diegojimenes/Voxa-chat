import type {
  AuthResponseDto,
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
}

export const authApi = new AuthApi();
