import {
  getNoiseSuppressionPreset,
  type AdaptiveGatePreset,
  type NoiseSuppressionMode,
} from '../domain/noise-suppression';

export interface NoiseProcessorHandle {
  outputStream: MediaStream;
  processed: boolean;
  dispose: () => void;
}

export interface GateStepResult {
  changed: boolean;
  targetGain: number;
  timeConstantSec: number;
  gateOpen: boolean;
  noiseFloorRms: number;
  openThresholdRms: number;
  closeThresholdRms: number;
}

const GATE_POLL_INTERVAL_MS = 25;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Controlador adaptativo de noise gate com rastreamento de piso de ruído,
 * histerese (openThreshold > closeThreshold) e hold time para evitar corte seco de sílabas.
 */
export class AdaptiveNoiseGateController {
  private noiseFloorRms: number;
  private gateOpen: boolean;
  private lastOpenAtMs: number;

  constructor(
    private readonly preset: AdaptiveGatePreset,
    initialTimeMs = Date.now(),
  ) {
    this.noiseFloorRms = clamp(
      preset.initialNoiseFloorRms,
      preset.minNoiseFloorRms,
      preset.maxNoiseFloorRms,
    );
    this.gateOpen = true;
    this.lastOpenAtMs = initialTimeMs;
  }

  getThresholds(): { openThresholdRms: number; closeThresholdRms: number } {
    const closeThresholdRms = Math.max(
      this.preset.minCloseRms,
      this.noiseFloorRms * this.preset.closeFloorMultiplier,
    );
    const openThresholdRms = Math.max(
      this.preset.minOpenRms,
      this.noiseFloorRms * this.preset.openFloorMultiplier,
      closeThresholdRms + 0.002,
    );
    return { openThresholdRms, closeThresholdRms };
  }

  getNoiseFloorRms(): number {
    return this.noiseFloorRms;
  }

  isOpen(): boolean {
    return this.gateOpen;
  }

  step(rms: number, nowMs: number): GateStepResult {
    const safeRms = Number.isFinite(rms) && rms > 0 ? rms : 0;
    const { openThresholdRms, closeThresholdRms } = this.getThresholds();

    let changed = false;
    let targetGain = this.gateOpen ? 1 : this.preset.closedGain;
    let timeConstantSec = this.preset.releaseTcSec;

    if (safeRms >= openThresholdRms) {
      this.lastOpenAtMs = nowMs;
      if (!this.gateOpen) {
        this.gateOpen = true;
        changed = true;
        targetGain = 1;
        timeConstantSec = this.preset.attackTcSec;
      }
    } else if (
      this.gateOpen &&
      safeRms < closeThresholdRms &&
      nowMs - this.lastOpenAtMs >= this.preset.holdMs
    ) {
      this.gateOpen = false;
      changed = true;
      targetGain = this.preset.closedGain;
      timeConstantSec = this.preset.releaseTcSec;
    }

    // Atualiza o piso de ruído apenas fora de picos de voz para não abafar o orador.
    if (safeRms < openThresholdRms) {
      const alpha =
        safeRms < this.noiseFloorRms
          ? this.preset.floorFallAlpha
          : this.preset.floorRiseAlpha;
      const nextFloor = this.noiseFloorRms + alpha * (safeRms - this.noiseFloorRms);
      this.noiseFloorRms = clamp(
        nextFloor,
        this.preset.minNoiseFloorRms,
        this.preset.maxNoiseFloorRms,
      );
    }

    const updated = this.getThresholds();
    return {
      changed,
      targetGain,
      timeConstantSec,
      gateOpen: this.gateOpen,
      noiseFloorRms: this.noiseFloorRms,
      openThresholdRms: updated.openThresholdRms,
      closeThresholdRms: updated.closeThresholdRms,
    };
  }
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function computeRms(analyser: AnalyserNode): number {
  const len = analyser.fftSize;
  if (typeof analyser.getFloatTimeDomainData === 'function') {
    const buf = new Float32Array(len);
    analyser.getFloatTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i += 1) {
      const sample = buf[i] ?? 0;
      sumSq += sample * sample;
    }
    return Math.sqrt(sumSq / Math.max(1, buf.length));
  }

  if (typeof analyser.getByteTimeDomainData === 'function') {
    const buf = new Uint8Array(len);
    analyser.getByteTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i += 1) {
      const normalized = ((buf[i] ?? 128) - 128) / 128;
      sumSq += normalized * normalized;
    }
    return Math.sqrt(sumSq / Math.max(1, buf.length));
  }

  return 0;
}

export function createNoiseProcessor(
  rawStream: MediaStream,
  mode: NoiseSuppressionMode = 'strong',
): NoiseProcessorHandle {
  const preset = getNoiseSuppressionPreset(mode);
  if (mode === 'off' || !preset.gate.enabled) {
    return {
      outputStream: rawStream,
      processed: false,
      dispose: () => {},
    };
  }

  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    return {
      outputStream: rawStream,
      processed: false,
      dispose: () => {},
    };
  }

  let ctx: AudioContext | null = null;
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let disposed = false;

  try {
    ctx = new AudioCtx();
    if (typeof ctx.createMediaStreamDestination !== 'function') {
      void ctx.close().catch(() => {});
      return {
        outputStream: rawStream,
        processed: false,
        dispose: () => {},
      };
    }

    const source = ctx.createMediaStreamSource(rawStream);

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = preset.highpassFreqHz;
    highpass.Q.value = preset.highpassQ;

    let lastFilterNode: AudioNode = highpass;
    let lowpass: BiquadFilterNode | null = null;
    if (preset.lowpassFreqHz !== null) {
      lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = preset.lowpassFreqHz;
      lowpass.Q.value = preset.lowpassQ;
      highpass.connect(lowpass);
      lastFilterNode = lowpass;
    }

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = preset.compressor.thresholdDb;
    compressor.knee.value = preset.compressor.kneeDb;
    compressor.ratio.value = preset.compressor.ratio;
    compressor.attack.value = preset.compressor.attackSec;
    compressor.release.value = preset.compressor.releaseSec;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;

    const gate = ctx.createGain();
    gate.gain.value = 1;

    const destination = ctx.createMediaStreamDestination();

    source.connect(highpass);
    lastFilterNode.connect(compressor);
    compressor.connect(analyser);
    compressor.connect(gate);
    gate.connect(destination);

    const gateController = new AdaptiveNoiseGateController(
      preset.gate,
      Date.now(),
    );

    intervalId = setInterval(() => {
      if (disposed || !ctx) return;
      const rms = computeRms(analyser);
      const decision = gateController.step(rms, Date.now());
      if (decision.changed) {
        gate.gain.setTargetAtTime(
          decision.targetGain,
          ctx.currentTime,
          decision.timeConstantSec,
        );
      }
    }, GATE_POLL_INTERVAL_MS);

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
      try {
        source.disconnect();
        highpass.disconnect();
        lowpass?.disconnect();
        compressor.disconnect();
        analyser.disconnect();
        gate.disconnect();
      } catch {
        // Ignora falhas de desconexão em teardown
      }
      for (const track of destination.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignora
        }
      }
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
    };

    return {
      outputStream: destination.stream,
      processed: true,
      dispose,
    };
  } catch {
    if (intervalId !== null) {
      clearInterval(intervalId);
    }
    if (ctx) {
      void ctx.close().catch(() => {});
    }
    return {
      outputStream: rawStream,
      processed: false,
      dispose: () => {},
    };
  }
}

export function createStrongNoiseProcessor(
  rawStream: MediaStream,
): NoiseProcessorHandle {
  return createNoiseProcessor(rawStream, 'strong');
}
