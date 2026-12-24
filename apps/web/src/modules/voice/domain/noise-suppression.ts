export type NoiseSuppressionMode = 'off' | 'standard' | 'strong';

export const NOISE_SUPPRESSION_STORAGE_KEY = 'voxa.voice.noiseSuppression';
export const DEFAULT_NOISE_SUPPRESSION_MODE: NoiseSuppressionMode = 'standard';

export function isNoiseSuppressionMode(value: unknown): value is NoiseSuppressionMode {
  return value === 'off' || value === 'standard' || value === 'strong';
}

export function readNoiseSuppressionMode(): NoiseSuppressionMode {
  try {
    const raw = window.localStorage.getItem(NOISE_SUPPRESSION_STORAGE_KEY);
    return isNoiseSuppressionMode(raw) ? raw : DEFAULT_NOISE_SUPPRESSION_MODE;
  } catch {
    return DEFAULT_NOISE_SUPPRESSION_MODE;
  }
}

export function writeNoiseSuppressionMode(mode: NoiseSuppressionMode): void {
  try {
    window.localStorage.setItem(NOISE_SUPPRESSION_STORAGE_KEY, mode);
  } catch {
    // Ignora falhas de acesso/quota no localStorage
  }
}

export function getMicrophoneConstraintsForMode(
  mode: NoiseSuppressionMode,
): MediaTrackConstraints {
  if (mode === 'off') {
    return {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };
  }
  return {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  };
}

export function getNoiseSuppressionLabel(mode: NoiseSuppressionMode): string {
  switch (mode) {
    case 'off':
      return 'Desligado';
    case 'strong':
      return 'Forte';
    case 'standard':
    default:
      return 'Padrão';
  }
}
