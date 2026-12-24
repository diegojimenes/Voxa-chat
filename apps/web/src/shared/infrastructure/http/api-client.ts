import type { ErrorCode, HttpErrorResponse } from '@voxa/contracts';
import { webEnv } from '../../config/env';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: ErrorCode;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

function resolveServerMediaUrls(value: unknown, serverOrigin: string): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('/api/v1/media/') || value.startsWith('/api/v1/stickers/assets/')) {
      return `${serverOrigin}${value}`;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveServerMediaUrls(item, serverOrigin));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, resolveServerMediaUrls(item, serverOrigin)]),
    );
  }

  return value;
}

export class ApiClient {
  private token: string | null = null;

  constructor(private readonly baseUrl: string = webEnv.apiUrl) {}

  setAccessToken(token: string | null): void {
    this.token = token;
  }

  getAccessToken(): string | null {
    return this.token;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const headers: Record<string, string> = {
      ...(options.headers ?? {}),
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    let body: BodyInit | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const response = await fetch(`${this.baseUrl}${normalizedPath}`, {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: options.signal,
    });

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const parsed: unknown = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const errorPayload =
        typeof parsed === 'object' && parsed !== null && 'error' in parsed
          ? (parsed as HttpErrorResponse).error
          : undefined;

      throw new ApiError(
        response.status,
        errorPayload?.code ?? 'INTERNAL_SERVER_ERROR',
        errorPayload?.message ?? 'Não foi possível concluir a requisição.',
        errorPayload?.details,
      );
    }

    const serverOrigin = new URL(this.baseUrl).origin;
    return resolveServerMediaUrls(parsed, serverOrigin) as T;
  }

  get<T>(path: string, signal?: AbortSignal): Promise<T> {
    return this.request<T>(path, { method: 'GET', signal });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, { method: 'POST', body });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, { method: 'PATCH', body });
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }

  upload<T>(path: string, formData: FormData): Promise<T> {
    return this.request<T>(path, { method: 'POST', formData });
  }
}

export const apiClient = new ApiClient();
