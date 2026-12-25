export type AudioDeviceKind = 'audioinput' | 'audiooutput';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  kind: AudioDeviceKind;
}

const INPUT_STORAGE_KEY = 'voxa.voice.audio-input-device.v1';
const OUTPUT_STORAGE_KEY = 'voxa.voice.audio-output-device.v1';
const VOLUME_STORAGE_KEY = 'voxa.voice.remote-volumes.v1';

function readStorage(key: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private browsing or restricted webviews.
  }
}

export function readAudioInputDeviceId(): string {
  return readStorage(INPUT_STORAGE_KEY);
}

export function readAudioOutputDeviceId(): string {
  return readStorage(OUTPUT_STORAGE_KEY);
}

export function writeAudioInputDeviceId(deviceId: string): void {
  writeStorage(INPUT_STORAGE_KEY, deviceId);
}

export function writeAudioOutputDeviceId(deviceId: string): void {
  writeStorage(OUTPUT_STORAGE_KEY, deviceId);
}

export function readRemoteAudioVolumes(): Record<string, number> {
  const raw = readStorage(VOLUME_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([, value]) => typeof value === 'number' && Number.isFinite(value),
      ),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

export function writeRemoteAudioVolumes(volumes: Record<string, number>): void {
  writeStorage(VOLUME_STORAGE_KEY, JSON.stringify(volumes));
}

export async function enumerateAudioDevices(): Promise<AudioDeviceOption[]> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return [];
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter(
        (device): device is MediaDeviceInfo =>
          device.kind === 'audioinput' || device.kind === 'audiooutput',
      )
      .map((device, index) => ({
        deviceId: device.deviceId,
        label:
          device.label ||
          `${device.kind === 'audioinput' ? 'Microfone' : 'Saída de áudio'} ${index + 1}`,
        kind: device.kind as AudioDeviceKind,
      }));
  } catch {
    return [];
  }
}

export function clampRemoteAudioVolume(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 1));
}
