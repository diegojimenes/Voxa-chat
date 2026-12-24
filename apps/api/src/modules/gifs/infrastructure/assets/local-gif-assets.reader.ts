import fs from 'node:fs';
import path from 'node:path';
import { Injectable } from '@nestjs/common';
import type {
  LocalGifAssetsPort,
  LocalGifAssetStream,
} from '../../domain/ports/local-gif-assets.port';
import { LOCAL_GIF_FILENAMES } from '../catalog/local-gif-catalog';

const SAFE_GIF_FILENAME = /^[a-z0-9-]+\.gif$/;

function resolveGifsAssetsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../../assets/gifs'),
    path.resolve(__dirname, '../../../../../assets/gifs'),
    path.resolve(process.cwd(), 'assets/gifs'),
    path.resolve(process.cwd(), 'apps/api/assets/gifs'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  return candidates[0];
}

@Injectable()
export class LocalGifAssetsReader implements LocalGifAssetsPort {
  private readonly assetsDir: string;

  constructor() {
    this.assetsDir = resolveGifsAssetsDir();
  }

  async getAsset(filename: string): Promise<LocalGifAssetStream | null> {
    const clean = filename.trim();
    if (!SAFE_GIF_FILENAME.test(clean) || !LOCAL_GIF_FILENAMES.has(clean)) {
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
        mimeType: 'image/gif',
        sizeBytes: stat.size,
      };
    } catch {
      return null;
    }
  }
}
