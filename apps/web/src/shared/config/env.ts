export interface WebEnvConfig {
  apiUrl: string;
  wsUrl: string;
}

function isLocalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  );
}

function resolveWebEnv(): WebEnvConfig {
  const configuredApi = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '');
  const configuredWs = (import.meta.env.VITE_WS_URL as string | undefined)?.trim().replace(/\/+$/, '');

  if (
    typeof window !== 'undefined' &&
    window.location?.hostname &&
    !isLocalHost(window.location.hostname)
  ) {
    const origin = window.location.origin.replace(/\/+$/, '');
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
