import fs from 'node:fs';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import type {
  BuiltinSoundpadAssetInfo,
  BuiltinSoundpadAssetsPort,
  BuiltinSoundpadAssetStream,
} from '../../domain/ports/builtin-soundpad-assets.port';
import { OFFICIAL_SOUNDPAD_FILENAMES } from '../catalog/official-soundpad-catalog';

const SAFE_FILENAME_RE = /^[a-z0-9-]+\.wav$/;

function resolveSoundpadAssetsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../../../assets/soundpad'),
    path.resolve(process.cwd(), 'assets/soundpad'),
    path.resolve(process.cwd(), 'apps/api/assets/soundpad'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0] as string;
}

@Injectable()
export class LocalSoundpadAssetsReader implements BuiltinSoundpadAssetsPort {
  private readonly baseDir: string;

  constructor() {
    this.baseDir = resolveSoundpadAssetsDir();
  }

  resolveSafePath(filename: string): string | null {
    const clean = filename.trim();
    if (!SAFE_FILENAME_RE.test(clean) || !OFFICIAL_SOUNDPAD_FILENAMES.has(clean)) {
      return null;
    }
    const resolved = path.resolve(this.baseDir, clean);
    const rel = path.relative(this.baseDir, resolved);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      return null;
    }
    return resolved;
  }

  async stat(filename: string): Promise<BuiltinSoundpadAssetInfo | null> {
    const filePath = this.resolveSafePath(filename);
    if (!filePath) {
      return null;
    }
    try {
      const info = await stat(filePath);
      if (!info.isFile() || info.size <= 0) {
        return null;
      }
      return {
        filename: filename.trim(),
        mimeType: 'audio/wav',
        sizeBytes: info.size,
      };
    } catch {
      return null;
    }
  }

  async openReadStream(
    filename: string,
    range?: { start: number; end: number },
  ): Promise<BuiltinSoundpadAssetStream | null> {
    const filePath = this.resolveSafePath(filename);
    if (!filePath) {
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
        filename: filename.trim(),
        mimeType: 'audio/wav',
        sizeBytes: info.size,
        stream,
      };
    } catch {
      return null;
    }
  }
}
