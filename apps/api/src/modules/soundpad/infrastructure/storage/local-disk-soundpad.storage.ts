import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { SoundpadMimeType } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type {
  SoundpadAudioReadStream,
  SoundpadAudioStoragePort,
  StoredSoundpadAudioInfo,
} from '../../domain/ports/soundpad-audio-storage.port';

const SAFE_KEY_RE = /^soundpad\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\.(mp3|ogg|wav|webm)$/;

@Injectable()
export class LocalDiskSoundpadStorage implements SoundpadAudioStoragePort {
  private readonly baseDir: string;

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    this.baseDir = path.resolve(process.cwd(), env.SOUNDPAD_LOCAL_DIR);
  }

  private resolveSafePath(storageKey: string): string {
    const clean = storageKey.replace(/\\/g, '/').trim();
    if (
      !clean ||
      clean.includes('\0') ||
      clean.includes('..') ||
      !SAFE_KEY_RE.test(clean)
    ) {
      throw new DomainError('VALIDATION_ERROR', 'Chave de armazenamento de som inválida.');
    }
    const resolved = path.resolve(this.baseDir, clean);
    const rel = path.relative(this.baseDir, resolved);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new DomainError('VALIDATION_ERROR', 'Chave de armazenamento de som inválida.');
    }
    return resolved;
  }

  async save(input: {
    storageKey: string;
    buffer: Buffer;
    mimeType: SoundpadMimeType;
  }): Promise<StoredSoundpadAudioInfo> {
    const filePath = this.resolveSafePath(input.storageKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, input.buffer);
    return {
      storageKey: input.storageKey,
      sizeBytes: input.buffer.length,
    };
  }

  async stat(storageKey: string): Promise<{ sizeBytes: number } | null> {
    let filePath: string;
    try {
      filePath = this.resolveSafePath(storageKey);
    } catch {
      return null;
    }
    try {
      const info = await stat(filePath);
      if (!info.isFile() || info.size <= 0) {
        return null;
      }
      return { sizeBytes: info.size };
    } catch {
      return null;
    }
  }

  async openReadStream(
    storageKey: string,
    range?: { start: number; end: number },
  ): Promise<SoundpadAudioReadStream | null> {
    let filePath: string;
    try {
      filePath = this.resolveSafePath(storageKey);
    } catch {
      return null;
    }
    try {
      const info = await stat(filePath);
      if (!info.isFile() || info.size <= 0) {
        return null;
      }
      const stream = range
        ? createReadStream(filePath, { start: range.start, end: range.end })
        : createReadStream(filePath);
      return {
        sizeBytes: info.size,
        stream,
      };
    } catch {
      return null;
    }
  }

  async delete(storageKey: string): Promise<void> {
    let filePath: string;
    try {
      filePath = this.resolveSafePath(storageKey);
    } catch {
      return;
    }
    await rm(filePath, { force: true }).catch(() => undefined);
  }
}
