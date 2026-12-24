export const SOUNDPAD_VOLUME_STORAGE_KEY = 'voxa.soundpad.volume';
export const SOUNDPAD_MUTED_STORAGE_KEY = 'voxa.soundpad.muted';
export const SOUNDPAD_DEFAULT_VOLUME = 0.8;

export function clampSoundpadVolume(value: number): number {
  if (!Number.isFinite(value)) return SOUNDPAD_DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}

export function readSoundpadVolume(): number {
  try {
    const raw = window.localStorage.getItem(SOUNDPAD_VOLUME_STORAGE_KEY);
    if (raw === null) return SOUNDPAD_DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return SOUNDPAD_DEFAULT_VOLUME;
    return clampSoundpadVolume(parsed);
  } catch {
    return SOUNDPAD_DEFAULT_VOLUME;
  }
}

export function writeSoundpadVolume(volume: number): void {
  try {
    window.localStorage.setItem(
      SOUNDPAD_VOLUME_STORAGE_KEY,
      String(clampSoundpadVolume(volume)),
    );
  } catch {
    // Ignora falhas de acesso/quota no localStorage
  }
}

export function readSoundpadMuted(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUNDPAD_MUTED_STORAGE_KEY);
    if (raw === null) return false;
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function writeSoundpadMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(SOUNDPAD_MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignora falhas de acesso/quota no localStorage
  }
}
