import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStrongNoiseProcessor } from './noise-processor';

describe('noise-processor', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('faz fallback gracioso quando AudioContext não está disponível', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);

    const rawStream = { getTracks: () => [] } as unknown as MediaStream;
    const handle = createStrongNoiseProcessor(rawStream);

    expect(handle.processed).toBe(false);
    expect(handle.outputStream).toBe(rawStream);
    expect(() => handle.dispose()).not.toThrow();
  });

  it('constrói cadeia highpass + compressor + gate com histerese e limpa no dispose()', () => {
    vi.useFakeTimers();

    const setTargetAtTime = vi.fn();
    const stopOutputTrack = vi.fn();
    const outputStream = {
      getTracks: () => [{ stop: stopOutputTrack }],
    } as unknown as MediaStream;

    let currentSamples = new Float32Array(512).fill(0.05); // RMS alto -> gate aberto
    const closeCtx = vi.fn().mockResolvedValue(undefined);
    const disconnect = vi.fn();

    const FakeAudioContext = vi.fn().mockImplementation(() => ({
      currentTime: 1.0,
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect })),
      createBiquadFilter: vi.fn(() => ({
        type: 'lowpass',
        frequency: { value: 0 },
        Q: { value: 0 },
        connect: vi.fn(),
        disconnect,
      })),
      createDynamicsCompressor: vi.fn(() => ({
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: vi.fn(),
        disconnect,
      })),
      createAnalyser: vi.fn(() => ({
        fftSize: 512,
        getFloatTimeDomainData: (buf: Float32Array) => {
          buf.set(currentSamples);
        },
        disconnect,
      })),
      createGain: vi.fn(() => ({
        gain: { value: 1, setTargetAtTime },
        connect: vi.fn(),
        disconnect,
      })),
      createMediaStreamDestination: vi.fn(() => ({ stream: outputStream })),
      close: closeCtx,
    }));

    vi.stubGlobal('AudioContext', FakeAudioContext);

    const rawStream = { getTracks: () => [] } as unknown as MediaStream;
    const handle = createStrongNoiseProcessor(rawStream);

    expect(handle.processed).toBe(true);
    expect(handle.outputStream).toBe(outputStream);

    // Abaixa RMS abaixo de 0.013 e avança 200ms (> hold 180ms) -> fecha gate
    currentSamples = new Float32Array(512).fill(0.002);
    vi.advanceTimersByTime(220);
    expect(setTargetAtTime).toHaveBeenCalledWith(0.02, 1.0, 0.065);

    // Sobe RMS acima de 0.024 -> reabre gate
    currentSamples = new Float32Array(512).fill(0.04);
    vi.advanceTimersByTime(30);
    expect(setTargetAtTime).toHaveBeenCalledWith(1, 1.0, 0.008);

    handle.dispose();
    expect(disconnect).toHaveBeenCalled();
    expect(stopOutputTrack).toHaveBeenCalledTimes(1);
    expect(closeCtx).toHaveBeenCalledTimes(1);
  });
});
