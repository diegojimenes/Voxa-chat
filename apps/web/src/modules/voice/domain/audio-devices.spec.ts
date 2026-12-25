import { describe, expect, it, vi } from 'vitest';
import {
  clampRemoteAudioVolume,
  enumerateAudioDevices,
  readRemoteAudioVolumes,
  writeRemoteAudioVolumes,
} from './audio-devices';

describe('audio device preferences', () => {
  it('clamps per-user volume and persists it locally', () => {
    const values = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    expect(clampRemoteAudioVolume(-1)).toBe(0);
    expect(clampRemoteAudioVolume(2)).toBe(1);
    writeRemoteAudioVolumes({ user1: 0.35 });
    expect(readRemoteAudioVolumes()).toEqual({ user1: 0.35 });
  });

  it('lists only audio inputs and outputs with a usable fallback label', async () => {
    const previous = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { deviceId: 'mic-1', kind: 'audioinput', label: 'Microfone USB' },
          { deviceId: 'speaker-1', kind: 'audiooutput', label: '' },
          { deviceId: 'camera-1', kind: 'videoinput', label: 'Camera' },
        ]),
      },
    });
    await expect(enumerateAudioDevices()).resolves.toEqual([
      { deviceId: 'mic-1', kind: 'audioinput', label: 'Microfone USB' },
      { deviceId: 'speaker-1', kind: 'audiooutput', label: 'Saída de áudio 2' },
    ]);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: previous });
  });
});
