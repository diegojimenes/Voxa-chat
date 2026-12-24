import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readMusicMuted,
  readMusicVolume,
  writeMusicMuted,
  writeMusicVolume,
} from './music-storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('music-storage', () => {
  let memoryStorage: Storage;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns defaults when localStorage is empty or has invalid values', () => {
    expect(readMusicVolume()).toBe(0.8);
    expect(readMusicMuted()).toBe(false);

    memoryStorage.setItem('voxa.music.volume', 'not-a-number');
    expect(readMusicVolume()).toBe(0.8);

    memoryStorage.setItem('voxa.music.volume', '2.5');
    expect(readMusicVolume()).toBe(1);

    memoryStorage.setItem('voxa.music.volume', '-0.3');
    expect(readMusicVolume()).toBe(0);
  });

  it('persists and restores clamped volume and muted flags', () => {
    writeMusicVolume(0.45);
    writeMusicMuted(true);
    expect(readMusicVolume()).toBe(0.45);
    expect(readMusicMuted()).toBe(true);

    writeMusicVolume(5);
    writeMusicMuted(false);
    expect(readMusicVolume()).toBe(1);
    expect(readMusicMuted()).toBe(false);
  });

  it('handles storage quota and access errors safely without throwing', () => {
    vi.spyOn(memoryStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(memoryStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(readMusicVolume()).toBe(0.8);
    expect(readMusicMuted()).toBe(false);
    expect(() => writeMusicVolume(0.5)).not.toThrow();
    expect(() => writeMusicMuted(true)).not.toThrow();
  });
});
