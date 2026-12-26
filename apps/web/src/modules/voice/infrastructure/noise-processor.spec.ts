import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNoiseSuppressionPreset } from '../domain/noise-suppression';
import {
  AdaptiveNoiseGateController,
  createNoiseProcessor,
  createStrongNoiseProcessor,
} from './noise-processor';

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

  it('retorna stream original sem criar AudioContext no modo off', () => {
    const FakeAudioContext = vi.fn();
    vi.stubGlobal('AudioContext', FakeAudioContext);

    const rawStream = { getTracks: () => [] } as unknown as MediaStream;
    const handle = createNoiseProcessor(rawStream, 'off');

    expect(handle.processed).toBe(false);
    expect(handle.outputStream).toBe(rawStream);
    expect(FakeAudioContext).not.toHaveBeenCalled();
  });

  it('adapta o piso de ruído, mantém histerese e respeita hold time no AdaptiveNoiseGateController', () => {
    const preset = getNoiseSuppressionPreset('strong').gate;
    const gate = new AdaptiveNoiseGateController(preset, 1000);

    const initialThresholds = gate.getThresholds();
    expect(initialThresholds.openThresholdRms).toBeGreaterThan(
      initialThresholds.closeThresholdRms,
    );

    // Ruído contínuo moderado abaixo do openThreshold eleva lentamente o piso
    const beforeFloor = gate.getNoiseFloorRms();
    let t = 1025;
    for (let i = 0; i < 20; i += 1) {
      gate.step(0.014, t);
      t += 25;
    }
    const raisedFloor = gate.getNoiseFloorRms();
    expect(raisedFloor).toBeGreaterThan(beforeFloor);

    const adaptedThresholds = gate.getThresholds();
    expect(adaptedThresholds.openThresholdRms).toBeGreaterThan(
      adaptedThresholds.closeThresholdRms,
    );
    expect(adaptedThresholds.openThresholdRms).toBeGreaterThanOrEqual(
      initialThresholds.openThresholdRms,
    );

    // Sinal abaixo do closeThreshold antes do holdMs não fecha o gate
    const freshGate = new AdaptiveNoiseGateController(preset, 2000);
    expect(freshGate.step(0.001, 2100).changed).toBe(false);
    expect(freshGate.isOpen()).toBe(true);

    // Após holdMs (240ms) fecha com release suave (0.14s)
    const closed = freshGate.step(0.001, 2260);
    expect(closed.changed).toBe(true);
    expect(closed.gateOpen).toBe(false);
    expect(closed.targetGain).toBe(preset.closedGain);
    expect(closed.timeConstantSec).toBeCloseTo(0.14, 3);

    // Sinal acima de openThreshold reabre com ataque rápido (0.008s)
    const reopened = freshGate.step(0.05, 2300);
    expect(reopened.changed).toBe(true);
    expect(reopened.gateOpen).toBe(true);
    expect(reopened.targetGain).toBe(1);
    expect(reopened.timeConstantSec).toBeCloseTo(0.008, 3);
  });

  it('constrói cadeia highpass + lowpass + compressor + gate adaptativo no modo forte e limpa no dispose()', () => {
    vi.useFakeTimers();

    const setTargetAtTime = vi.fn();
    const stopOutputTrack = vi.fn();
    const outputStream = {
      getTracks: () => [{ stop: stopOutputTrack }],
    } as unknown as MediaStream;

    let currentSamples = new Float32Array(512).fill(0.05); // RMS alto -> gate aberto
    const closeCtx = vi.fn().mockResolvedValue(undefined);
    const disconnect = vi.fn();
    const createdFilters: Array<{
      type: string;
      frequency: { value: number };
      Q: { value: number };
    }> = [];

    const FakeAudioContext = vi.fn().mockImplementation(() => ({
      currentTime: 1.0,
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect })),
      createBiquadFilter: vi.fn(() => {
        const node = {
          type: 'lowpass',
          frequency: { value: 0 },
          Q: { value: 0 },
          connect: vi.fn(),
          disconnect,
        };
        createdFilters.push(node);
        return node;
      }),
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
    expect(createdFilters).toHaveLength(2);
    expect(createdFilters[0]?.type).toBe('highpass');
    expect(createdFilters[0]?.frequency.value).toBe(100);
    expect(createdFilters[1]?.type).toBe('lowpass');
    expect(createdFilters[1]?.frequency.value).toBe(8000);

    // Abaixa RMS abaixo de closeThreshold e avança 275ms (> hold 240ms) -> fecha gate com release 0.14s
    currentSamples = new Float32Array(512).fill(0.002);
    vi.advanceTimersByTime(275);
    expect(setTargetAtTime).toHaveBeenCalledWith(0.02, 1.0, 0.14);

    // Sobe RMS acima de openThreshold -> reabre gate com ataque 0.008s
    currentSamples = new Float32Array(512).fill(0.04);
    vi.advanceTimersByTime(30);
    expect(setTargetAtTime).toHaveBeenCalledWith(1, 1.0, 0.008);

    handle.dispose();
    expect(disconnect).toHaveBeenCalledTimes(6);
    expect(stopOutputTrack).toHaveBeenCalledTimes(1);
    expect(closeCtx).toHaveBeenCalledTimes(1);
  });

  it('usa apenas highpass no modo standard sem abafar agudos com lowpass', () => {
    const createdFilters: Array<{
      type: string;
      frequency: { value: number };
    }> = [];

    const FakeAudioContext = vi.fn().mockImplementation(() => ({
      currentTime: 0,
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createBiquadFilter: vi.fn(() => {
        const node = {
          type: 'lowpass',
          frequency: { value: 0 },
          Q: { value: 0 },
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
        createdFilters.push(node);
        return node;
      }),
      createDynamicsCompressor: vi.fn(() => ({
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createAnalyser: vi.fn(() => ({
        fftSize: 512,
        getFloatTimeDomainData: vi.fn(),
        disconnect: vi.fn(),
      })),
      createGain: vi.fn(() => ({
        gain: { value: 1, setTargetAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createMediaStreamDestination: vi.fn(() => ({
        stream: { getTracks: () => [] },
      })),
      close: vi.fn().mockResolvedValue(undefined),
    }));

    vi.stubGlobal('AudioContext', FakeAudioContext);

    const rawStream = { getTracks: () => [] } as unknown as MediaStream;
    const handle = createNoiseProcessor(rawStream, 'standard');

    expect(handle.processed).toBe(true);
    expect(createdFilters).toHaveLength(1);
    expect(createdFilters[0]?.type).toBe('highpass');
    expect(createdFilters[0]?.frequency.value).toBe(85);
    handle.dispose();
  });
});
