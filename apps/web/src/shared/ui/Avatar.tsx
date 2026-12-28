import { resolveServerAssetUrl } from '../infrastructure/http/server-url';

export interface AvatarProps {
  displayName: string;
  avatarUrl: string | null;
  size?: number;
  online?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function sanitizeAvatarUrl(raw: string | null): string | null {
  const resolved = resolveServerAssetUrl(raw);
  if (!resolved) return null;
  const trimmed = resolved.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    try {
      const parsed = new URL(trimmed, 'https://voxa.local');
      if (parsed.origin !== 'https://voxa.local') return null;
      return encodeURI(`${parsed.pathname}${parsed.search}`);
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'blob:'
    ) {
      return encodeURI(parsed.href);
    }
  } catch {
    return null;
  }
  return null;
}

export function Avatar({
  displayName,
  avatarUrl,
  size = 36,
  online,
}: AvatarProps) {
  const safeAvatarUrl = sanitizeAvatarUrl(avatarUrl);

  return (
    <span
      className="voxa-avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.38)),
      }}
      aria-label={displayName}
    >
      {safeAvatarUrl &&
      (safeAvatarUrl.startsWith('https://') ||
        safeAvatarUrl.startsWith('http://') ||
        safeAvatarUrl.startsWith('blob:') ||
        (safeAvatarUrl.startsWith('/') && !safeAvatarUrl.startsWith('//'))) ? (
        <img
          className="voxa-avatar__img"
          src={safeAvatarUrl}
          alt={displayName}
          referrerPolicy="no-referrer"
        />
      ) : (
        getInitials(displayName)
      )}
      {online !== undefined ? (
        <span
          className={`voxa-avatar__dot ${
            online ? 'voxa-avatar__dot--online' : 'voxa-avatar__dot--offline'
          }`}
          title={online ? 'Online' : 'Offline'}
        />
      ) : null}
    </span>
  );
}