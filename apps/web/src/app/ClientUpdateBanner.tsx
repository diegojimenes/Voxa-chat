import { useEffect, useState } from 'react';
import { getClientVersionInfo } from '../shared/infrastructure/client/client-update.api';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

const SEMVER_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function parseSemver(version: string): [number, number, number] | null {
  const match = SEMVER_PATTERN.exec(version.trim());
  if (!match) {
    return null;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isSemverOlder(local: string, required: string): boolean {
  const localParts = parseSemver(local);
  const requiredParts = parseSemver(required);
  if (!localParts || !requiredParts) {
    return false;
  }

  for (let i = 0; i < 3; i += 1) {
    if (localParts[i]! < requiredParts[i]!) {
      return true;
    }
    if (localParts[i]! > requiredParts[i]!) {
      return false;
    }
  }
  return false;
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]'
  );
}

function sanitizeDownloadUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    const isHttps = parsed.protocol === 'https:';
    const isLoopbackHttp =
      parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname);
    if (!isHttps && !isLoopbackHttp) {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return encodeURI(parsed.href);
  } catch {
    return null;
  }
}

export function ClientUpdateBanner() {
  const [update, setUpdate] = useState<{
    url: string;
    blocking: boolean;
    version: string;
  } | null>(null);

  useEffect(() => {
    if (!window.__TAURI_INTERNALS__) return;

    let cancelled = false;
    void getClientVersionInfo()
      .then(async (info) => {
        if (cancelled || !info.requiredVersion || !info.downloadUrl) return;
        const safeUrl = sanitizeDownloadUrl(info.downloadUrl);
        if (!safeUrl) return;

        const { invoke } = await import('@tauri-apps/api/core');
        const local = await invoke<string>('client_version');
        if (!cancelled && isSemverOlder(local, info.requiredVersion)) {
          setUpdate({
            url: safeUrl,
            blocking: info.blocking,
            version: info.requiredVersion,
          });
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;

  return (
    <div className="client-update-banner" role="alert">
      <span>Uma nova versão do Zunir ({update.version}) está disponível.</span>{' '}
      <a href={update.url} target="_blank" rel="noopener noreferrer">
        Baixar atualização
      </a>
      {update.blocking && <strong> Atualize para continuar usando o app.</strong>}
    </div>
  );
}
