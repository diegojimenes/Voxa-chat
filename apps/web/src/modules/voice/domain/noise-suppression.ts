export type NoiseSuppressionMode = 'off' | 'standard' | 'strong';

export interface CompressorPreset {
  thresholdDb: number;
  kneeDb: number;
  ratio: number;
  attackSec: number;
  releaseSec: number;
}

export interface AdaptiveGatePreset {
  enabled: boolean;
  initialNoiseFloorRms: number;
  minNoiseFloorRms: number;
  maxNoiseFloorRms: number;
  openFloorMultiplier: number;
  closeFloorMultiplier: number;
  minOpenRms: number;
  minCloseRms: number;
  holdMs: number;
  attackTcSec: number;
  releaseTcSec: number;
  closedGain: number;
  floorRiseAlpha: number;
  floorFallAlpha: number;
}

export interface NoiseSuppressionPreset {
  mode: NoiseSuppressionMode;
  highpassFreqHz: number;
  highpassQ: number;
  lowpassFreqHz: number | null;
  lowpassQ: number;
  compressor: CompressorPreset;
  gate: AdaptiveGatePreset;
}

export const NOISE_SUPPRESSION_STORAGE_KEY = 'voxa.voice.noiseSuppression';
export const DEFAULT_NOISE_SUPPRESSION_MODE: NoiseSuppressionMode = 'standard';

export const NOISE_SUPPRESSION_PRESETS: Record<
  NoiseSuppressionMode,
  NoiseSuppressionPreset
> = {
  off: {
    mode: 'off',
    highpassFreqHz: 0,
    highpassQ: 0.707,
    lowpassFreqHz: null,
    lowpassQ: 0.707,
    compressor: {
      thresholdDb: 0,
      kneeDb: 0,
      ratio: 1,
      attackSec: 0.01,
      releaseSec: 0.1,
    },
    gate: {
      enabled: false,
      initialNoiseFloorRms: 0.004,
      minNoiseFloorRms: 0.002,
      maxNoiseFloorRms: 0.02,
      openFloorMultiplier: 3,
      closeFloorMultiplier: 1.8,
      minOpenRms: 0.02,
      minCloseRms: 0.012,
      holdMs: 200,
      attackTcSec: 0.008,
      releaseTcSec: 0.14,
      closedGain: 1,
      floorRiseAlpha: 0.015,
      floorFallAlpha: 0.08,
    },
  },
  standard: {
    mode: 'standard',
    highpassFreqHz: 85,
    highpassQ: 0.707,
    lowpassFreqHz: null,
    lowpassQ: 0.707,
    compressor: {
      thresholdDb: -20,
      kneeDb: 20,
      ratio: 2.5,
      attackSec: 0.008,
      releaseSec: 0.14,
    },
    gate: {
      enabled: true,
      initialNoiseFloorRms: 0.004,
      minNoiseFloorRms: 0.002,
      maxNoiseFloorRms: 0.018,
      openFloorMultiplier: 3.2,
      closeFloorMultiplier: 1.8,
      minOpenRms: 0.018,
      minCloseRms: 0.01,
      holdMs: 220,
      attackTcSec: 0.008,
      releaseTcSec: 0.14,
      closedGain: 0.12,
      floorRiseAlpha: 0.015,
      floorFallAlpha: 0.08,
    },
  },
  strong: {
    mode: 'strong',
    highpassFreqHz: 100,
    highpassQ: 0.707,
    lowpassFreqHz: 8000,
    lowpassQ: 0.707,
    compressor: {
      thresholdDb: -24,
      kneeDb: 18,
      ratio: 3.5,
      attackSec: 0.005,
      releaseSec: 0.12,
    },
    gate: {
      enabled: true,
      initialNoiseFloorRms: 0.006,
      minNoiseFloorRms: 0.003,
      maxNoiseFloorRms: 0.025,
      openFloorMultiplier: 3.8,
      closeFloorMultiplier: 2.1,
      minOpenRms: 0.024,
      minCloseRms: 0.013,
      holdMs: 240,
      attackTcSec: 0.008,
      releaseTcSec: 0.14,
      closedGain: 0.02,
      floorRiseAlpha: 0.02,
      floorFallAlpha: 0.08,
    },
  },
};

export function getNoiseSuppressionPreset(
  mode: NoiseSuppressionMode,
): NoiseSuppressionPreset {
  return NOISE_SUPPRESSION_PRESETS[mode] ?? NOISE_SUPPRESSION_PRESETS.standard;
}

export function isNoiseSuppressionMode(
  value: unknown,
): value is NoiseSuppressionMode {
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
