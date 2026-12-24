import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOUNDPAD_MAX_SIZE_BYTES } from '@voxa/contracts';
import { OFFICIAL_SOUNDPAD_PACK } from '../catalog/official-soundpad-catalog';
import { MagicBytesAudioValidator } from './magic-bytes-audio.validator';

function makeWav(durationMs: number, sampleRate = 8000): Buffer {
  const numSamples = Math.round((sampleRate * durationMs) / 1000);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

function makeOggPage(payload: Buffer, granule: bigint): Buffer {
  const header = Buffer.alloc(27 + 1);
  header.write('OggS', 0, 'ascii');
  header[4] = 0; // version
  header[5] = 0;
  header.writeBigInt64LE(granule, 6);
  header[26] = 1; // 1 segment
  header[27] = payload.length;
  return Buffer.concat([header, payload]);
}

function makeOggOpus(durationMs: number): Buffer {
  const head = Buffer.alloc(19);
  head.write('OpusHead', 0, 'ascii');
  head[8] = 1;
  head[9] = 1;
  head.writeUInt16LE(312, 10); // preSkip
  const page1 = makeOggPage(head, 0n);
  const granule = BigInt(Math.round((durationMs / 1000) * 48000) + 312);
  const page2 = makeOggPage(Buffer.from([0x01, 0x02, 0x03]), granule);
  return Buffer.concat([page1, page2]);
}

function makeOggVorbis(durationMs: number, sampleRate = 44100): Buffer {
  const head = Buffer.alloc(30);
  head[0] = 0x01;
  head.write('vorbis', 1, 'ascii');
  head.writeUInt32LE(sampleRate, 12);
  const page1 = makeOggPage(head, 0n);
  const granule = BigInt(Math.round((durationMs / 1000) * sampleRate));
  const page2 = makeOggPage(Buffer.from([0xaa, 0xbb]), granule);
  return Buffer.concat([page1, page2]);
}

function makeMp3(frameCount: number, withId3 = false): Buffer {
  // MPEG1 Layer III, 128 kbps, 44100 Hz, no padding => frameSize = floor(144 * 128000 / 44100) = 417 bytes
  // 1152 / 44100 = 26.1224 ms per frame
  const frameSize = 417;
  const frames: Buffer[] = [];
  for (let i = 0; i < frameCount; i++) {
    const f = Buffer.alloc(frameSize);
    f[0] = 0xff;
    f[1] = 0xfb; // MPEG1 Layer III no CRC
    f[2] = 0x90; // bitrateIdx=9 (128kbps), sampleRateIdx=0 (44100), padding=0
    f[3] = 0x00;
    frames.push(f);
  }
  const body = Buffer.concat(frames);
  if (!withId3) return body;
  const id3 = Buffer.alloc(10 + 16);
  id3.write('ID3', 0, 'ascii');
  id3[3] = 3;
  id3[9] = 16; // syncsafe size = 16
  return Buffer.concat([id3, body]);
}

function ebmlElement(idBytes: number[], payload: Buffer): Buffer {
  const len = payload.length;
  let sizeBuf: Buffer;
  if (len < 127) {
    sizeBuf = Buffer.from([0x80 | len]);
  } else {
    sizeBuf = Buffer.from([0x40 | ((len >> 8) & 0x3f), len & 0xff]);
  }
  return Buffer.concat([Buffer.from(idBytes), sizeBuf, payload]);
}

function makeWebm(options: {
  docType?: string;
  trackType?: number;
  infoDurationMs?: number;
  clusterTimecodeMs?: number;
}): Buffer {
  const docType = Buffer.from(options.docType ?? 'webm', 'ascii');
  const ebml = ebmlElement([0x1a, 0x45, 0xdf, 0xa3], ebmlElement([0x42, 0x82], docType));

  const infoParts: Buffer[] = [
    ebmlElement([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40])), // 1_000_000 ns
  ];
  if (options.infoDurationMs !== undefined) {
    const durBuf = Buffer.alloc(4);
    durBuf.writeFloatBE(options.infoDurationMs, 0);
    infoParts.push(ebmlElement([0x44, 0x89], durBuf));
  }
  const info = ebmlElement([0x15, 0x49, 0xa9, 0x66], Buffer.concat(infoParts));

  const trackEntry = ebmlElement(
    [0xae],
    ebmlElement([0x83], Buffer.from([options.trackType ?? 2])),
  );
  const tracks = ebmlElement([0x16, 0x54, 0xae, 0x6b], trackEntry);

  const segParts: Buffer[] = [info, tracks];
  if (options.clusterTimecodeMs !== undefined) {
    const tc = Buffer.alloc(2);
    tc.writeUInt16BE(options.clusterTimecodeMs, 0);
    const simpleBlock = Buffer.from([0x81, 0x00, 0x14, 0x80, 0x00]); // track 1, rel +20ms
    const cluster = ebmlElement(
      [0x1f, 0x43, 0xb6, 0x75],
      Buffer.concat([
        ebmlElement([0xe7], tc),
        ebmlElement([0xa3], simpleBlock),
      ]),
    );
    segParts.push(cluster);
  }

  const segment = ebmlElement([0x18, 0x53, 0x80, 0x67], Buffer.concat(segParts));
  return Buffer.concat([ebml, segment]);
}

describe('MagicBytesAudioValidator', () => {
  const validator = new MagicBytesAudioValidator();

  it('validates all 6 generated official WAV assets', () => {
    const assetsDir = path.resolve(__dirname, '../../../../../assets/soundpad');
    for (const item of OFFICIAL_SOUNDPAD_PACK) {
      const buf = fs.readFileSync(path.join(assetsDir, item.filename));
      const res = validator.validate(buf);
      expect(res.mimeType).toBe('audio/wav');
      expect(res.extension).toBe('wav');
      expect(res.durationMs).toBeGreaterThan(0);
      expect(res.durationMs).toBeLessThanOrEqual(10_000);
    }
  });

  it('validates WAV, OGG (Opus & Vorbis), MP3 (with/without ID3) and WebM (Info & MediaRecorder Cluster)', () => {
    const wav = validator.validate(makeWav(2500));
    expect(wav).toMatchObject({ mimeType: 'audio/wav', extension: 'wav', durationMs: 2500 });

    const opus = validator.validate(makeOggOpus(1800));
    expect(opus).toMatchObject({ mimeType: 'audio/ogg', extension: 'ogg', durationMs: 1800 });

    const vorbis = validator.validate(makeOggVorbis(3000));
    expect(vorbis).toMatchObject({ mimeType: 'audio/ogg', extension: 'ogg', durationMs: 3000 });

    const mp3 = validator.validate(makeMp3(40, true));
    expect(mp3.mimeType).toBe('audio/mpeg');
    expect(mp3.extension).toBe('mp3');
    expect(mp3.durationMs).toBeGreaterThan(1000);
    expect(mp3.durationMs).toBeLessThan(1100);

    const webmInfo = validator.validate(makeWebm({ infoDurationMs: 2400 }));
    expect(webmInfo).toMatchObject({
      mimeType: 'audio/webm',
      extension: 'webm',
      durationMs: 2400,
    });

    const webmCluster = validator.validate(makeWebm({ clusterTimecodeMs: 1500 }));
    expect(webmCluster).toMatchObject({
      mimeType: 'audio/webm',
      extension: 'webm',
      durationMs: 1540,
    });
  });

  it('rejects oversized, >10s, video WebM, Matroska, Theora OGG, fake ID3 and arbitrary buffers', () => {
    expect(() => validator.validate(Buffer.alloc(0))).toThrow();
    expect(() => validator.validate(Buffer.alloc(SOUNDPAD_MAX_SIZE_BYTES + 1))).toThrow(
      /2 MB/,
    );
    expect(() => validator.validate(makeWav(10_500))).toThrow(/10 segundos/);
    expect(() => validator.validate(makeMp3(400))).toThrow(/10 segundos/);
    expect(() => validator.validate(makeOggOpus(11_000))).toThrow(/10 segundos/);
    expect(() => validator.validate(makeWebm({ infoDurationMs: 12_000 }))).toThrow(
      /10 segundos/,
    );

    // WebM video track or Matroska
    expect(() => validator.validate(makeWebm({ trackType: 1, infoDurationMs: 1000 }))).toThrow(
      /WebM somente áudio/,
    );
    expect(() =>
      validator.validate(makeWebm({ docType: 'matroska', infoDurationMs: 1000 })),
    ).toThrow(/WebM/);

    // OGG Theora video
    const theora = makeOggPage(Buffer.from('\x80theora00000000000', 'binary'), 0n);
    expect(() => validator.validate(theora)).toThrow(/Opus ou Vorbis/);

    // Fake ID3 prefix with garbage body
    const fakeId3 = Buffer.concat([
      Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0]),
      Buffer.from('not-an-mp3-frame-at-all'),
    ]);
    expect(() => validator.validate(fakeId3)).toThrow(/MP3/);

    // WebP RIFF spoofing (RIFF....WEBP)
    const webp = Buffer.from('RIFF\x20\x00\x00\x00WEBPxxxxxxxxxxxx', 'binary');
    expect(() => validator.validate(webp)).toThrow(/não suportado/);
  });
});
