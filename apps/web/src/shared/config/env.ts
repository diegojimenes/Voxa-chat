export interface WebEnvConfig {
  apiUrl: string;
  wsUrl: string;
}

const DESKTOP_SERVER_URL_KEY = 'voxa.desktop.serverUrl';

function isLocalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.localhost')
  );
}

function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) {
    end -= 1;
  }
  return value.slice(0, end);
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function validateDesktopServerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' && isLocalHost(parsed.hostname.toLowerCase());
    if (!isHttps && !isLocalHttp) {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getStoredDesktopServerUrl(): string | null {
  if (!isTauriRuntime()) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(DESKTOP_SERVER_URL_KEY);
    if (!raw) {
      return null;
    }
    return validateDesktopServerUrl(raw);
  } catch {
    return null;
  }
}

export function setStoredDesktopServerUrl(raw: string | null): string | null {
  if (!isTauriRuntime()) {
    return null;
  }
  try {
    if (raw === null || raw.trim() === '') {
      window.localStorage.removeItem(DESKTOP_SERVER_URL_KEY);
      return null;
    }
    const validated = validateDesktopServerUrl(raw);
    if (!validated) {
      return null;
    }
    window.localStorage.setItem(DESKTOP_SERVER_URL_KEY, validated);
    return validated;
  } catch {
    return null;
  }
}

function resolveWebEnv(): WebEnvConfig {
  const rawApi = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  const rawWs = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  const configuredApi = rawApi ? trimTrailingSlashes(rawApi) : undefined;
  const configuredWs = rawWs ? trimTrailingSlashes(rawWs) : undefined;

  const desktopOverride = getStoredDesktopServerUrl();
  if (desktopOverride) {
    return {
      apiUrl: `${desktopOverride}/api/v1`,
      wsUrl: desktopOverride,
    };
  }

  if (
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    !isLocalHost(window.location.hostname)
  ) {
    const origin = trimTrailingSlashes(window.location.origin);
    return {
      apiUrl: `${origin}/api/v1`,
      wsUrl: origin,
    };
  }

  return {
    apiUrl: configuredApi || 'http://localhost:3101/api/v1',
    wsUrl: configuredWs || 'http://localhost:3101',
  };
}

export const webEnv: WebEnvConfig = resolveWebEnv();
