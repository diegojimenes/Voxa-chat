export interface NoiseProcessorHandle {
  outputStream: MediaStream;
  processed: boolean;
  dispose: () => void;
}

const HIGHPASS_FREQ_HZ = 85;
const HIGHPASS_Q = 0.707;
const COMPRESSOR_THRESHOLD_DB = -24;
const COMPRESSOR_KNEE_DB = 18;
const COMPRESSOR_RATIO = 4;
const GATE_OPEN_RMS = 0.024;
const GATE_CLOSE_RMS = 0.013;
const GATE_HOLD_MS = 180;
const GATE_ATTACK_TC = 0.008;
const GATE_RELEASE_TC = 0.065;
const GATE_CLOSED_GAIN = 0.02;
const GATE_POLL_INTERVAL_MS = 25;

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

export function createStrongNoiseProcessor(
  rawStream: MediaStream,
): NoiseProcessorHandle {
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
    highpass.frequency.value = HIGHPASS_FREQ_HZ;
    highpass.Q.value = HIGHPASS_Q;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = COMPRESSOR_THRESHOLD_DB;
    compressor.knee.value = COMPRESSOR_KNEE_DB;
    compressor.ratio.value = COMPRESSOR_RATIO;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;

    const gate = ctx.createGain();
    gate.gain.value = 1;

    const destination = ctx.createMediaStreamDestination();

    source.connect(highpass);
    highpass.connect(compressor);
    compressor.connect(analyser);
    compressor.connect(gate);
    gate.connect(destination);

    let gateOpen = true;
    let lastOpenAt = Date.now();

    intervalId = setInterval(() => {
      if (disposed || !ctx) return;
      const rms = computeRms(analyser);
      const now = Date.now();

      if (rms >= GATE_OPEN_RMS) {
        lastOpenAt = now;
        if (!gateOpen) {
          gateOpen = true;
          gate.gain.setTargetAtTime(1, ctx.currentTime, GATE_ATTACK_TC);
        }
      } else if (gateOpen && rms < GATE_CLOSE_RMS && now - lastOpenAt >= GATE_HOLD_MS) {
        gateOpen = false;
        gate.gain.setTargetAtTime(GATE_CLOSED_GAIN, ctx.currentTime, GATE_RELEASE_TC);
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
