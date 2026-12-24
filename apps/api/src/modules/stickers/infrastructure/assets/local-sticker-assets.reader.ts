import fs from 'node:fs';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import type {
  BuiltinStickerAssetsPort,
  BuiltinStickerAssetStream,
} from '../../domain/ports/builtin-sticker-assets.port';
import { OFFICIAL_STICKER_FILENAMES } from '../catalog/official-sticker-catalog';

const SAFE_STICKER_FILENAME = /^[a-z0-9-]+\.(png|webp)$/;

function resolveStickersAssetsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../../assets/stickers'),
    path.resolve(__dirname, '../../../../../assets/stickers'),
    path.resolve(process.cwd(), 'assets/stickers'),
    path.resolve(process.cwd(), 'apps/api/assets/stickers'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  return candidates[0];
}

@Injectable()
export class LocalStickerAssetsReader implements BuiltinStickerAssetsPort {
  private readonly assetsDir: string;

  constructor() {
    this.assetsDir = resolveStickersAssetsDir();
  }

  getPublicUrl(filename: string): string {
    return `/api/v1/stickers/assets/${filename}`;
  }

  async getAsset(filename: string): Promise<BuiltinStickerAssetStream | null> {
    const clean = filename.trim();
    if (!SAFE_STICKER_FILENAME.test(clean) || !OFFICIAL_STICKER_FILENAMES.has(clean)) {
      return null;
    }

    const fullPath = path.resolve(this.assetsDir, clean);
    const relative = path.relative(this.assetsDir, fullPath);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      return null;
    }

    try {
      const stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) {
        return null;
      }
      return {
        stream: fs.createReadStream(fullPath),
        mimeType: clean.endsWith('.webp') ? 'image/webp' : 'image/png',
        sizeBytes: stat.size,
      };
    } catch {
      return null;
    }
  }
}
