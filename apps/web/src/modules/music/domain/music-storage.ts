const VOLUME_KEY = 'voxa.music.volume';
const MUTED_KEY = 'voxa.music.muted';
const DEFAULT_VOLUME = 0.8;

export function readMusicVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const value = Number(raw);
    if (!Number.isFinite(value)) return DEFAULT_VOLUME;
    return Math.min(1, Math.max(0, value));
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function writeMusicVolume(volume: number): void {
  try {
    window.localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
  } catch {
    // ignore storage failures
  }
}

export function readMusicMuted(): boolean {
  try {
    const raw = window.localStorage.getItem(MUTED_KEY);
    if (raw === null) return false;
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function writeMusicMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage failures
  }
}
