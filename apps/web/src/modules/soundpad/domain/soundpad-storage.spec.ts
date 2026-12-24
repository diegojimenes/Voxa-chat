import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SOUNDPAD_DEFAULT_VOLUME,
  SOUNDPAD_MUTED_STORAGE_KEY,
  SOUNDPAD_VOLUME_STORAGE_KEY,
  readSoundpadMuted,
  readSoundpadVolume,
  writeSoundpadMuted,
  writeSoundpadVolume,
} from './soundpad-storage';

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

describe('soundpad-storage', () => {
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

  it('retorna volume padrão 0.8 e muted false quando não há valores salvos', () => {
    expect(readSoundpadVolume()).toBe(SOUNDPAD_DEFAULT_VOLUME);
    expect(readSoundpadMuted()).toBe(false);
  });

  it('persiste e lê volume respeitando limites 0..1', () => {
    writeSoundpadVolume(0.45);
    expect(memoryStorage.getItem(SOUNDPAD_VOLUME_STORAGE_KEY)).toBe('0.45');
    expect(readSoundpadVolume()).toBe(0.45);

    writeSoundpadVolume(1.8);
    expect(readSoundpadVolume()).toBe(1);

    writeSoundpadVolume(-0.5);
    expect(readSoundpadVolume()).toBe(0);
  });

  it('retorna fallback quando o valor salvo é inválido', () => {
    memoryStorage.setItem(SOUNDPAD_VOLUME_STORAGE_KEY, 'not-a-number');
    expect(readSoundpadVolume()).toBe(SOUNDPAD_DEFAULT_VOLUME);
  });

  it('persiste e lê estado mutedLocal', () => {
    writeSoundpadMuted(true);
    expect(memoryStorage.getItem(SOUNDPAD_MUTED_STORAGE_KEY)).toBe('1');
    expect(readSoundpadMuted()).toBe(true);

    writeSoundpadMuted(false);
    expect(memoryStorage.getItem(SOUNDPAD_MUTED_STORAGE_KEY)).toBe('0');
    expect(readSoundpadMuted()).toBe(false);
  });

  it('tolera erros de acesso ou quota no localStorage sem lançar exceção', () => {
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
      configurable: true,
      writable: true,
    });

    expect(() => writeSoundpadVolume(0.5)).not.toThrow();
    expect(() => writeSoundpadMuted(true)).not.toThrow();
    expect(readSoundpadVolume()).toBe(SOUNDPAD_DEFAULT_VOLUME);
    expect(readSoundpadMuted()).toBe(false);
  });
});
