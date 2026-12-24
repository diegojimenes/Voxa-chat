import { Injectable } from '@nestjs/common';
import {
  SOUNDPAD_MAX_DURATION_MS,
  SOUNDPAD_MAX_SIZE_BYTES,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  SoundpadAudioValidatorPort,
  ValidatedSoundpadAudio,
} from '../../domain/ports/soundpad-audio-validator.port';

// MPEG bitrates (kbps) indexed by [versionGroup][layerIndex][bitrateIdx]
// versionGroup: 0 = MPEG1, 1 = MPEG2 / MPEG2.5
// layerIndex: 0 = Layer I, 1 = Layer II, 2 = Layer III
const MPEG_BITRATES: readonly (readonly (readonly number[])[])[] = [
  // MPEG 1
  [
    [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0],
    [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0],
    [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0],
  ],
  // MPEG 2 & 2.5
  [
    [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
    [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0],
  ],
];

// Sample rates indexed by versionBits (0=MPEG2.5, 1=reserved, 2=MPEG2, 3=MPEG1)
const MPEG_SAMPLE_RATES: Record<number, readonly number[]> = {
  0: [11025, 12000, 8000],
  2: [22050, 24000, 16000],
  3: [44100, 48000, 32000],
};

function readEbmlVint(
  buf: Buffer,
  offset: number,
  isId: boolean,
): { value: number; length: number; unknownSize: boolean } | null {
  if (offset >= buf.length) return null;
  const first = buf[offset]!;
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || offset + length > buf.length) return null;

  let value = isId ? first : first & ~mask;
  let allOnes = !isId && (first & ~mask) === mask - 1;
  for (let i = 1; i < length; i++) {
    const byte = buf[offset + i]!;
    value = value * 256 + byte;
    if (byte !== 0xff) {
      allOnes = false;
    }
  }
  return { value, length, unknownSize: !isId && allOnes };
}

function readUIntBE(buf: Buffer, offset: number, length: number): number {
  let value = 0;
  for (let i = 0; i < length; i++) {
    value = value * 256 + (buf[offset + i] ?? 0);
  }
  return value;
}

function assertDurationValid(durationMs: number): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new DomainError(
      'SOUNDPAD_INVALID_AUDIO',
      'Não foi possível ler a duração do arquivo de áudio.',
    );
  }
  const rounded = Math.round(durationMs);
  if (rounded <= 0) {
    throw new DomainError(
      'SOUNDPAD_INVALID_AUDIO',
      'Não foi possível ler a duração do arquivo de áudio.',
    );
  }
  if (rounded > SOUNDPAD_MAX_DURATION_MS) {
    throw new DomainError(
      'SOUNDPAD_AUDIO_TOO_LONG',
      'O áudio deve ter no máximo 10 segundos.',
      { maxDurationMs: SOUNDPAD_MAX_DURATION_MS, durationMs: rounded },
    );
  }
  return rounded;
}

@Injectable()
export class MagicBytesAudioValidator implements SoundpadAudioValidatorPort {
  validate(buffer: Buffer): ValidatedSoundpadAudio {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Envie um arquivo de áudio válido.');
    }
    if (buffer.length > SOUNDPAD_MAX_SIZE_BYTES) {
      throw new DomainError(
        'SOUNDPAD_AUDIO_TOO_LARGE',
        'O arquivo de áudio excede o limite de 2 MB.',
        { maxSizeBytes: SOUNDPAD_MAX_SIZE_BYTES, sizeBytes: buffer.length },
      );
    }

    // 1. WAV: RIFF....WAVE
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    ) {
      const durationMs = this.parseWavDurationMs(buffer);
      return {
        mimeType: 'audio/wav',
        extension: 'wav',
        sizeBytes: buffer.length,
        durationMs: assertDurationValid(durationMs),
      };
    }

    // 2. OGG: OggS + version 0x00
    if (
      buffer.length >= 28 &&
      buffer[0] === 0x4f &&
      buffer[1] === 0x67 &&
      buffer[2] === 0x67 &&
      buffer[3] === 0x53 &&
      buffer[4] === 0x00
    ) {
      const durationMs = this.parseOggDurationMs(buffer);
      return {
        mimeType: 'audio/ogg',
        extension: 'ogg',
        sizeBytes: buffer.length,
        durationMs: assertDurationValid(durationMs),
      };
    }

    // 3. WebM: EBML header 0x1A 0x45 0xDF 0xA3
    if (
      buffer.length >= 16 &&
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    ) {
      const durationMs = this.parseWebmDurationMs(buffer);
      return {
        mimeType: 'audio/webm',
        extension: 'webm',
        sizeBytes: buffer.length,
        durationMs: assertDurationValid(durationMs),
      };
    }

    // 4. MP3: ID3v2 header or MPEG frame sync
    if (
      (buffer.length >= 10 && buffer.subarray(0, 3).toString('ascii') === 'ID3') ||
      (buffer.length >= 4 && buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0)
    ) {
      const durationMs = this.parseMp3DurationMs(buffer);
      return {
        mimeType: 'audio/mpeg',
        extension: 'mp3',
        sizeBytes: buffer.length,
        durationMs: assertDurationValid(durationMs),
      };
    }

    throw new DomainError(
      'SOUNDPAD_UNSUPPORTED_TYPE',
      'Formato de áudio não suportado. Use MP3, OGG, WAV ou WebM.',
    );
  }

  private parseWavDurationMs(buf: Buffer): number {
    let offset = 12;
    let byteRate = 0;
    let dataBytes = -1;

    while (offset + 8 <= buf.length) {
      const chunkId = buf.subarray(offset, offset + 4).toString('ascii');
      const chunkSize = buf.readUInt32LE(offset + 4);
      const payloadOffset = offset + 8;

      if (chunkId === 'fmt ') {
        if (chunkSize < 16 || payloadOffset + 16 > buf.length) {
          throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo WAV inválido.');
        }
        const numChannels = buf.readUInt16LE(payloadOffset + 2);
        const sampleRate = buf.readUInt32LE(payloadOffset + 4);
        const rawByteRate = buf.readUInt32LE(payloadOffset + 8);
        const bitsPerSample = buf.readUInt16LE(payloadOffset + 14);
        byteRate =
          rawByteRate > 0
            ? rawByteRate
            : sampleRate > 0 && numChannels > 0 && bitsPerSample > 0
              ? sampleRate * numChannels * (bitsPerSample / 8)
              : 0;
      } else if (chunkId === 'data') {
        const available = Math.max(0, buf.length - payloadOffset);
        dataBytes = Math.min(chunkSize, available);
      }

      const advance = chunkSize + (chunkSize & 1);
      if (advance < 0 || payloadOffset + advance <= offset) {
        break;
      }
      offset = payloadOffset + advance;
    }

    if (byteRate <= 0 || dataBytes <= 0) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo WAV inválido ou incompleto.');
    }
    return (dataBytes / byteRate) * 1000;
  }

  private parseOggDurationMs(buf: Buffer): number {
    let offset = 0;
    let codec: 'opus' | 'vorbis' | null = null;
    let preSkip = 0;
    let sampleRate = 0;
    let lastGranule = -1n;
    let pageCount = 0;

    while (offset + 27 <= buf.length) {
      if (
        buf[offset] !== 0x4f ||
        buf[offset + 1] !== 0x67 ||
        buf[offset + 2] !== 0x67 ||
        buf[offset + 3] !== 0x53 ||
        buf[offset + 4] !== 0x00
      ) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo OGG corrompido.');
      }

      const granule = buf.readBigInt64LE(offset + 6);
      const segCount = buf[offset + 26]!;
      const lacingStart = offset + 27;
      if (lacingStart + segCount > buf.length) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo OGG truncado.');
      }

      let payloadSize = 0;
      for (let i = 0; i < segCount; i++) {
        payloadSize += buf[lacingStart + i]!;
      }
      const payloadStart = lacingStart + segCount;
      if (payloadStart + payloadSize > buf.length) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo OGG truncado.');
      }

      if (pageCount === 0) {
        const payload = buf.subarray(payloadStart, payloadStart + payloadSize);
        if (payload.length >= 12 && payload.subarray(0, 8).toString('ascii') === 'OpusHead') {
          codec = 'opus';
          preSkip = payload.readUInt16LE(10);
          sampleRate = 48000;
        } else if (
          payload.length >= 16 &&
          payload[0] === 0x01 &&
          payload.subarray(1, 7).toString('ascii') === 'vorbis'
        ) {
          codec = 'vorbis';
          sampleRate = payload.readUInt32LE(12);
        } else {
          throw new DomainError(
            'SOUNDPAD_UNSUPPORTED_TYPE',
            'Apenas OGG de áudio (Opus ou Vorbis) é suportado.',
          );
        }
      }

      if (granule >= 0n) {
        lastGranule = granule;
      }
      pageCount++;
      offset = payloadStart + payloadSize;
    }

    if (!codec || sampleRate <= 0 || lastGranule <= 0n) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo OGG inválido.');
    }

    const totalSamples =
      codec === 'opus' ? Number(lastGranule - BigInt(preSkip)) : Number(lastGranule);
    if (totalSamples <= 0) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo OGG inválido.');
    }
    return (totalSamples / sampleRate) * 1000;
  }

  private parseMp3DurationMs(buf: Buffer): number {
    let offset = 0;
    let end = buf.length;

    // Skip ID3v2 tag if present
    if (buf.length >= 10 && buf.subarray(0, 3).toString('ascii') === 'ID3') {
      const b6 = buf[6]!;
      const b7 = buf[7]!;
      const b8 = buf[8]!;
      const b9 = buf[9]!;
      if ((b6 & 0x80) !== 0 || (b7 & 0x80) !== 0 || (b8 & 0x80) !== 0 || (b9 & 0x80) !== 0) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Cabeçalho ID3 inválido.');
      }
      const tagSize = (b6 << 21) | (b7 << 14) | (b8 << 7) | b9;
      const hasFooter = (buf[5]! & 0x10) !== 0;
      offset = 10 + tagSize + (hasFooter ? 10 : 0);
      if (offset >= end) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo MP3 sem quadros de áudio.');
      }
    }

    // Ignore trailing ID3v1 tag (128 bytes starting with "TAG")
    if (end - offset >= 128 && buf.subarray(end - 128, end - 125).toString('ascii') === 'TAG') {
      end -= 128;
    }

    // Ignore trailing APEv2 footer if present
    if (end - offset >= 32 && buf.subarray(end - 32, end - 24).toString('ascii') === 'APETAGEX') {
      const apeSize = buf.readUInt32LE(end - 20);
      if (apeSize > 0 && end - offset > apeSize) {
        end -= apeSize;
      }
    }

    let frames = 0;
    let totalDurationMs = 0;

    while (offset + 4 <= end) {
      const b0 = buf[offset]!;
      const b1 = buf[offset + 1]!;
      const b2 = buf[offset + 2]!;

      if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) {
        if (frames === 0) {
          throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo MP3 inválido.');
        }
        break;
      }

      const versionBits = (b1 >> 3) & 0x03;
      const layerBits = (b1 >> 1) & 0x03;
      const bitrateIdx = (b2 >> 4) & 0x0f;
      const sampleRateIdx = (b2 >> 2) & 0x03;
      const padding = (b2 >> 1) & 0x01;

      if (
        versionBits === 1 ||
        layerBits === 0 ||
        bitrateIdx === 0 ||
        bitrateIdx === 15 ||
        sampleRateIdx === 3
      ) {
        if (frames === 0) {
          throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo MP3 com quadro inválido.');
        }
        break;
      }

      const versionGroup = versionBits === 3 ? 0 : 1;
      const layerIndex = 3 - layerBits; // 3->0 (L1), 2->1 (L2), 1->2 (L3)
      const bitrateKbps = MPEG_BITRATES[versionGroup]?.[layerIndex]?.[bitrateIdx] ?? 0;
      const sampleRate = MPEG_SAMPLE_RATES[versionBits]?.[sampleRateIdx] ?? 0;

      if (bitrateKbps <= 0 || sampleRate <= 0) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo MP3 inválido.');
      }

      let samplesPerFrame: number;
      let frameSize: number;
      if (layerBits === 3) {
        // Layer I
        samplesPerFrame = 384;
        frameSize = (Math.floor((12 * bitrateKbps * 1000) / sampleRate) + padding) * 4;
      } else if (layerBits === 2) {
        // Layer II
        samplesPerFrame = 1152;
        frameSize = Math.floor((144 * bitrateKbps * 1000) / sampleRate) + padding;
      } else {
        // Layer III
        samplesPerFrame = versionBits === 3 ? 1152 : 576;
        const coeff = versionBits === 3 ? 144 : 72;
        frameSize = Math.floor((coeff * bitrateKbps * 1000) / sampleRate) + padding;
      }

      if (frameSize < 4 || offset + frameSize > end) {
        if (frames === 0) {
          throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo MP3 truncado.');
        }
        break;
      }

      totalDurationMs += (samplesPerFrame / sampleRate) * 1000;
      frames++;
      offset += frameSize;
    }

    if (frames === 0 || (frames === 1 && offset < end)) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo MP3 inválido.');
    }
    return totalDurationMs;
  }

  private parseWebmDurationMs(buf: Buffer): number {
    // 1. Validate EBML header and DocType === 'webm'
    const ebmlId = readEbmlVint(buf, 0, true);
    if (!ebmlId || ebmlId.value !== 0x1a45dfa3) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Arquivo WebM inválido.');
    }
    const ebmlSize = readEbmlVint(buf, ebmlId.length, false);
    if (!ebmlSize || ebmlSize.unknownSize) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Cabeçalho WebM inválido.');
    }
    const ebmlEnd = ebmlId.length + ebmlSize.length + ebmlSize.value;
    if (ebmlEnd > buf.length) {
      throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Cabeçalho WebM truncado.');
    }

    let docType: string | null = null;
    let pos = ebmlId.length + ebmlSize.length;
    while (pos < ebmlEnd) {
      const id = readEbmlVint(buf, pos, true);
      if (!id) break;
      const size = readEbmlVint(buf, pos + id.length, false);
      if (!size || size.unknownSize) break;
      const dataStart = pos + id.length + size.length;
      const dataEnd = dataStart + size.value;
      if (dataEnd > ebmlEnd) break;
      if (id.value === 0x4282) {
        docType = buf.subarray(dataStart, dataEnd).toString('ascii').replace(/\0+$/, '');
      }
      pos = dataEnd;
    }

    if (docType !== 'webm') {
      throw new DomainError(
        'SOUNDPAD_UNSUPPORTED_TYPE',
        'Apenas contêiner WebM de áudio é suportado.',
      );
    }

    // 2. Scan Segment (0x18538067)
    let segPos = ebmlEnd;
    let segEnd = buf.length;
    if (segPos < buf.length) {
      const segId = readEbmlVint(buf, segPos, true);
      if (!segId || segId.value !== 0x18538067) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Segmento WebM ausente.');
      }
      const segSize = readEbmlVint(buf, segPos + segId.length, false);
      if (!segSize) {
        throw new DomainError('SOUNDPAD_INVALID_AUDIO', 'Segmento WebM inválido.');
      }
      segPos = segPos + segId.length + segSize.length;
      if (!segSize.unknownSize) {
        segEnd = Math.min(buf.length, segPos + segSize.value);
      }
    }

    let hasAudioTrack = false;
    let hasVideoTrack = false;
    let timecodeScale = 1_000_000;
    let infoDuration: number | null = null;
    let maxClusterEndTimecode = -1;

    while (segPos < segEnd) {
      const id = readEbmlVint(buf, segPos, true);
      if (!id) break;
      const size = readEbmlVint(buf, segPos + id.length, false);
      if (!size) break;
      const dataStart = segPos + id.length + size.length;
      const dataEnd = size.unknownSize
        ? segEnd
        : Math.min(segEnd, dataStart + size.value);

      if (id.value === 0x1549a966) {
        // Info
        let p = dataStart;
        while (p < dataEnd) {
          const cid = readEbmlVint(buf, p, true);
          if (!cid) break;
          const csize = readEbmlVint(buf, p + cid.length, false);
          if (!csize || csize.unknownSize) break;
          const cs = p + cid.length + csize.length;
          const ce = cs + csize.value;
          if (ce > dataEnd) break;
          if (cid.value === 0x2ad7b1 && csize.value >= 1 && csize.value <= 8) {
            timecodeScale = readUIntBE(buf, cs, csize.value);
          } else if (cid.value === 0x4489) {
            if (csize.value === 4) {
              infoDuration = buf.readFloatBE(cs);
            } else if (csize.value === 8) {
              infoDuration = buf.readDoubleBE(cs);
            }
          }
          p = ce;
        }
      } else if (id.value === 0x1654ae6b) {
        // Tracks
        let p = dataStart;
        while (p < dataEnd) {
          const cid = readEbmlVint(buf, p, true);
          if (!cid) break;
          const csize = readEbmlVint(buf, p + cid.length, false);
          if (!csize || csize.unknownSize) break;
          const cs = p + cid.length + csize.length;
          const ce = cs + csize.value;
          if (ce > dataEnd) break;
          if (cid.value === 0xae) {
            // TrackEntry
            let tp = cs;
            while (tp < ce) {
              const tid = readEbmlVint(buf, tp, true);
              if (!tid) break;
              const tsize = readEbmlVint(buf, tp + tid.length, false);
              if (!tsize || tsize.unknownSize) break;
              const ts = tp + tid.length + tsize.length;
              const te = ts + tsize.value;
              if (te > ce) break;
              if (tid.value === 0x83 && tsize.value >= 1 && tsize.value <= 4) {
                const trackType = readUIntBE(buf, ts, tsize.value);
                if (trackType === 1) hasVideoTrack = true;
                if (trackType === 2) hasAudioTrack = true;
              }
              tp = te;
            }
          }
          p = ce;
        }
      } else if (id.value === 0x1f43b675) {
        // Cluster
        let clusterTimecode = 0;
        let p = dataStart;
        while (p < dataEnd) {
          const cid = readEbmlVint(buf, p, true);
          if (!cid) break;
          const csize = readEbmlVint(buf, p + cid.length, false);
          if (!csize) break;
          const cs = p + cid.length + csize.length;
          const ce = csize.unknownSize ? dataEnd : Math.min(dataEnd, cs + csize.value);
          if (cid.value === 0xe7 && !csize.unknownSize && csize.value >= 1 && csize.value <= 8) {
            clusterTimecode = readUIntBE(buf, cs, csize.value);
            if (clusterTimecode > maxClusterEndTimecode) {
              maxClusterEndTimecode = clusterTimecode;
            }
          } else if (cid.value === 0xa3 && ce - cs >= 4) {
            // SimpleBlock: track VINT + int16BE relative timecode
            const trackVint = readEbmlVint(buf, cs, false);
            if (trackVint && cs + trackVint.length + 2 <= ce) {
              const relTimecode = buf.readInt16BE(cs + trackVint.length);
              const candidate = clusterTimecode + relTimecode;
              if (candidate > maxClusterEndTimecode) {
                maxClusterEndTimecode = candidate;
              }
            }
          } else if (cid.value === 0xa0) {
            // BlockGroup -> Block (0xA1)
            let bp = cs;
            while (bp < ce) {
              const bid = readEbmlVint(buf, bp, true);
              if (!bid) break;
              const bsize = readEbmlVint(buf, bp + bid.length, false);
              if (!bsize || bsize.unknownSize) break;
              const bs = bp + bid.length + bsize.length;
              const be = bs + bsize.value;
              if (be > ce) break;
              if (bid.value === 0xa1 && be - bs >= 4) {
                const trackVint = readEbmlVint(buf, bs, false);
                if (trackVint && bs + trackVint.length + 2 <= be) {
                  const relTimecode = buf.readInt16BE(bs + trackVint.length);
                  const candidate = clusterTimecode + relTimecode;
                  if (candidate > maxClusterEndTimecode) {
                    maxClusterEndTimecode = candidate;
                  }
                }
              }
              bp = be;
            }
          }
          if (ce <= p) break;
          p = ce;
        }
      }

      if (dataEnd <= segPos) break;
      segPos = dataEnd;
    }

    if (hasVideoTrack || !hasAudioTrack) {
      throw new DomainError(
        'SOUNDPAD_UNSUPPORTED_TYPE',
        'Apenas arquivos WebM somente áudio são suportados.',
      );
    }

    const infoDurationMs =
      infoDuration !== null && Number.isFinite(infoDuration) && infoDuration > 0
        ? (infoDuration * timecodeScale) / 1_000_000
        : null;
    const clusterDurationMs =
      maxClusterEndTimecode >= 0
        ? ((maxClusterEndTimecode + 20) * timecodeScale) / 1_000_000
        : null;

    if (infoDurationMs !== null && clusterDurationMs !== null) {
      return Math.max(infoDurationMs, clusterDurationMs);
    }
    if (infoDurationMs !== null) {
      return infoDurationMs;
    }
    if (clusterDurationMs !== null) {
      return clusterDurationMs;
    }

    throw new DomainError(
      'SOUNDPAD_INVALID_AUDIO',
      'Não foi possível determinar a duração do arquivo WebM.',
    );
  }
}
