import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiClient } from '../../../shared/infrastructure/http/api-client';
import type { MediaUploadResponseDto } from '@voxa/contracts';
import { socketClient } from '../../../shared/infrastructure/realtime/socket-client';
import type {
  AuthStatus,
  LoginRequestDto,
  PublicUserDto,
  RegisterRequestDto,
  UpdateProfileRequestDto,
  UserDto,
} from '../domain/auth.types';
import { authApi, type AuthApi } from '../infrastructure/auth.api';

const TOKEN_STORAGE_KEY = 'voxa_access_token';

export interface AuthContextValue {
  status: AuthStatus;
  user: UserDto | null;
  accessToken: string | null;
  login: (input: LoginRequestDto) => Promise<void>;
  register: (input: RegisterRequestDto) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: UpdateProfileRequestDto) => Promise<UserDto>;
  uploadAvatar: (file: File) => Promise<MediaUploadResponseDto>;
  searchUsers: (query: string, limit?: number) => Promise<PublicUserDto[]>;
  patchUser: (patch: Partial<UserDto>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  api?: AuthApi;
  initialUser?: UserDto | null;
  initialToken?: string | null;
}

export function AuthProvider({
  children,
  api = authApi,
  initialUser,
  initialToken,
}: AuthProviderProps) {
  const hasPresetSession = initialUser !== undefined;
  const [status, setStatus] = useState<AuthStatus>(
    hasPresetSession
      ? initialUser
        ? 'authenticated'
        : 'unauthenticated'
      : 'loading',
  );
  const [user, setUser] = useState<UserDto | null>(initialUser ?? null);
  const [accessToken, setAccessToken] = useState<string | null>(initialToken ?? null);

  const establishSession = useCallback((token: string, nextUser: UserDto) => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    apiClient.setAccessToken(token);
    socketClient.connect(token);
    setAccessToken(token);
    setUser(nextUser);
    setStatus('authenticated');
  }, []);

  const clearSession = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    apiClient.setAccessToken(null);
    socketClient.disconnect();
    setAccessToken(null);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    if (hasPresetSession) {
      return;
    }

    let cancelled = false;
    const savedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!savedToken) {
      setStatus('unauthenticated');
      return;
    }

    apiClient.setAccessToken(savedToken);
    api
      .me()
      .then((response) => {
        if (cancelled) return;
        establishSession(savedToken, response.user);
      })
      .catch(() => {
        if (cancelled) return;
        clearSession();
      });

    return () => {
      cancelled = true;
    };
  }, [api, clearSession, establishSession, hasPresetSession]);

  useEffect(() => {
    return () => {
      socketClient.disconnect();
    };
  }, []);

  const login = useCallback(
    async (input: LoginRequestDto) => {
      const response = await api.login(input);
      establishSession(response.accessToken, response.user);
    },
    [api, establishSession],
  );

  const register = useCallback(
    async (input: RegisterRequestDto) => {
      const response = await api.register(input);
      establishSession(response.accessToken, response.user);
    },
    [api, establishSession],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Even if network fails, clear client state cleanly.
    } finally {
      clearSession();
    }
  }, [api, clearSession]);

  const updateProfile = useCallback(
    async (input: UpdateProfileRequestDto): Promise<UserDto> => {
      const response = await api.updateProfile(input);
      setUser(response.user);
      return response.user;
    },
    [api],
  );

  const uploadAvatar = useCallback(
    (file: File): Promise<MediaUploadResponseDto> => api.uploadAvatar(file),
    [api],
  );

  const searchUsers = useCallback(
    async (query: string, limit = 10): Promise<PublicUserDto[]> => {
      const response = await api.searchUsers(query, limit);
      return response.items;
    },
    [api],
  );

  const patchUser = useCallback((patch: Partial<UserDto>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      login,
      register,
      logout,
      updateProfile,
      uploadAvatar,
      searchUsers,
      patchUser,
    }),
    [
      status,
      user,
      accessToken,
      login,
      register,
      logout,
      updateProfile,
      uploadAvatar,
      searchUsers,
      patchUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
