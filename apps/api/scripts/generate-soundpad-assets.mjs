import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '..', 'assets', 'soundpad');

const SAMPLE_RATE = 22050;
const NUM_CHANNELS = 1;
const BITS_PER_SAMPLE = 16;

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

function encodeWav(samples) {
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(NUM_CHANNELS, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * NUM_CHANNELS * (BITS_PER_SAMPLE / 8), 28);
  buf.writeUInt16LE(NUM_CHANNELS * (BITS_PER_SAMPLE / 8), 32);
  buf.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-0.95, Math.min(0.95, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function adsr(t, duration, attack, release) {
  if (t < 0 || t > duration) return 0;
  if (t < attack) return t / Math.max(0.001, attack);
  if (t > duration - release) return Math.max(0, (duration - t) / Math.max(0.001, release));
  return 1;
}

function synthAirhorn() {
  const duration = 0.95;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  const freqs = [392, 493.88, 587.33, 784];
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const env = adsr(t, duration, 0.025, 0.12);
    const vib = 1 + 0.008 * Math.sin(2 * Math.PI * 18 * t);
    let s = 0;
    for (const f of freqs) {
      const p = 2 * Math.PI * f * vib * t;
      s += Math.sin(p) + 0.35 * Math.sin(2 * p) + 0.18 * Math.sin(3 * p);
    }
    out[i] = Math.tanh((s / freqs.length) * 0.9) * 0.72 * env;
  }
  return out;
}

function synthBaDumTss() {
  const duration = 1.2;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  const rng = createRng(202);
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    // Hit 1: tom (0.0 - 0.28s)
    if (t < 0.28) {
      const f = 175 * Math.exp(-t * 4.5);
      s += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 14) * 0.75;
    }
    // Hit 2: low tom (0.28 - 0.60s)
    if (t >= 0.28 && t < 0.62) {
      const dt = t - 0.28;
      const f = 130 * Math.exp(-dt * 4.0);
      s += Math.sin(2 * Math.PI * f * dt) * Math.exp(-dt * 11) * 0.8;
    }
    // Hit 3: cymbal tss (0.56 - 1.2s)
    if (t >= 0.56) {
      const dt = t - 0.56;
      const noise = rng();
      const shimmer = 0.5 + 0.5 * Math.sin(2 * Math.PI * 5200 * dt);
      s += noise * shimmer * Math.exp(-dt * 5.2) * 0.45;
    }
    out[i] = Math.max(-0.9, Math.min(0.9, s));
  }
  return out;
}

function synthAplausos() {
  const duration = 1.6;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  const rng = createRng(203);
  const claps = [0.02, 0.11, 0.18, 0.27, 0.34, 0.43, 0.51, 0.6, 0.68, 0.77, 0.86, 0.96, 1.08, 1.22];
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const c of claps) {
      const dt = t - c;
      if (dt >= 0 && dt < 0.14) {
        s += rng() * Math.exp(-dt * 38) * 0.35;
      }
    }
    const bedEnv = adsr(t, duration, 0.08, 0.35);
    s += rng() * 0.12 * bedEnv;
    out[i] = Math.tanh(s * 1.1) * 0.68;
  }
  return out;
}

function synthGg() {
  const duration = 1.1;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  const notes = [
    { start: 0.0, dur: 0.16, freq: 523.25 },
    { start: 0.15, dur: 0.16, freq: 659.25 },
    { start: 0.3, dur: 0.16, freq: 783.99 },
    { start: 0.45, dur: 0.65, freq: 1046.5 },
  ];
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    let s = 0;
    for (const n of notes) {
      const dt = t - n.start;
      if (dt >= 0 && dt <= n.dur) {
        const env = adsr(dt, n.dur, 0.015, Math.min(0.25, n.dur * 0.5));
        s +=
          (Math.sin(2 * Math.PI * n.freq * dt) +
            0.3 * Math.sin(2 * Math.PI * n.freq * 2 * dt)) *
          env *
          0.45;
      }
    }
    out[i] = Math.tanh(s) * 0.75;
  }
  return out;
}

function synthSino() {
  const duration = 1.0;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  const partials = [
    { f: 880, a: 0.6, d: 3.6 },
    { f: 1760, a: 0.35, d: 5.5 },
    { f: 2637, a: 0.22, d: 7.5 },
    { f: 3520, a: 0.12, d: 10.0 },
  ];
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.008);
    let s = 0;
    for (const p of partials) {
      s += Math.sin(2 * Math.PI * p.f * t) * p.a * Math.exp(-t * p.d);
    }
    out[i] = s * attack * 0.72;
  }
  return out;
}

function synthLaser() {
  const duration = 0.7;
  const count = Math.floor(SAMPLE_RATE * duration);
  const out = new Float32Array(count);
  let phase = 0;
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 1800 * Math.exp(-t * 4.8) + 140;
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = adsr(t, duration, 0.01, 0.18);
    out[i] = (0.7 * Math.sin(phase) + 0.3 * Math.sin(2 * phase)) * env * 0.7;
  }
  return out;
}

const ASSETS = [
  { file: 'voxa-airhorn.wav', synth: synthAirhorn },
  { file: 'voxa-badumtss.wav', synth: synthBaDumTss },
  { file: 'voxa-aplausos.wav', synth: synthAplausos },
  { file: 'voxa-gg.wav', synth: synthGg },
  { file: 'voxa-sino.wav', synth: synthSino },
  { file: 'voxa-laser.wav', synth: synthLaser },
];

fs.mkdirSync(outDir, { recursive: true });
for (const asset of ASSETS) {
  const wav = encodeWav(asset.synth());
  fs.writeFileSync(path.join(outDir, asset.file), wav);
}
console.log(`Generated ${ASSETS.length} official soundpad WAV assets in ${outDir}`);
