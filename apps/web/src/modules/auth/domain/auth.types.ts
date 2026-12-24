export type {
  AuthResponseDto,
  LoginRequestDto,
  MeResponseDto,
  PublicUserDto,
  RegisterRequestDto,
  SearchUsersResponseDto,
  UpdateProfileRequestDto,
  UserDto,
} from '@voxa/contracts';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
