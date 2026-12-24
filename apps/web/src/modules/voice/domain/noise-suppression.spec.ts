import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NOISE_SUPPRESSION_MODE,
  NOISE_SUPPRESSION_STORAGE_KEY,
  getMicrophoneConstraintsForMode,
  getNoiseSuppressionLabel,
  readNoiseSuppressionMode,
  writeNoiseSuppressionMode,
} from './noise-suppression';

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

describe('noise-suppression', () => {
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
    Object.defineProperty(window, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('retorna modo padrão standard e valida valores salvos no localStorage', () => {
    expect(readNoiseSuppressionMode()).toBe(DEFAULT_NOISE_SUPPRESSION_MODE);

    writeNoiseSuppressionMode('strong');
    expect(memoryStorage.getItem(NOISE_SUPPRESSION_STORAGE_KEY)).toBe('strong');
    expect(readNoiseSuppressionMode()).toBe('strong');

    memoryStorage.setItem(NOISE_SUPPRESSION_STORAGE_KEY, 'invalid-mode');
    expect(readNoiseSuppressionMode()).toBe('standard');
  });

  it('tolera erros de localStorage sem lançar exceção', () => {
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('quota');
        },
      },
      configurable: true,
      writable: true,
    });

    expect(() => writeNoiseSuppressionMode('off')).not.toThrow();
    expect(readNoiseSuppressionMode()).toBe('standard');
  });

  it('gera constraints corretas e rótulos em PT-BR por modo', () => {
    expect(getMicrophoneConstraintsForMode('off')).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    });
    expect(getMicrophoneConstraintsForMode('standard')).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    });
    expect(getMicrophoneConstraintsForMode('strong')).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    });

    expect(getNoiseSuppressionLabel('off')).toBe('Desligado');
    expect(getNoiseSuppressionLabel('standard')).toBe('Padrão');
    expect(getNoiseSuppressionLabel('strong')).toBe('Forte');
  });
});
