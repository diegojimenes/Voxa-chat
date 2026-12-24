import type { MusicRoomStateDto } from '@voxa/contracts';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function durationMsOf(state: MusicRoomStateDto | null | undefined): number {
  if (!state?.currentTrack) return 0;
  if (state.durationMs > 0) return state.durationMs;
  return Math.max(0, Math.round(state.currentTrack.durationSec * 1000));
}

export function positionAtReceiptMs(state: MusicRoomStateDto): number {
  const durationMs = durationMsOf(state);
  if (state.status === 'idle' || state.status === 'loading' || !state.currentTrack) {
    return 0;
  }
  if (state.status === 'paused') {
    return clamp(state.pausedPositionMs ?? 0, 0, durationMs);
  }
  const startedAt = state.startedAtServerMs ?? state.serverNowMs;
  return clamp(state.serverNowMs - startedAt, 0, durationMs);
}

export function expectedPositionMs(
  state: MusicRoomStateDto,
  receiptPerfMs: number,
  nowPerfMs: number,
): number {
  const base = positionAtReceiptMs(state);
  const durationMs = durationMsOf(state);
  if (state.status !== 'playing') {
    return clamp(base, 0, durationMs);
  }
  const elapsed = Math.max(0, nowPerfMs - receiptPerfMs);
  return clamp(base + elapsed, 0, durationMs);
}

export function shouldCorrectDrift(driftMs: number, thresholdMs = 1500): boolean {
  return Math.abs(driftMs) > thresholdMs;
}

export function formatMusicTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatMusicDurationLabel(durationSec: number): string {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return '--:--';
  return formatMusicTime(durationSec);
}
