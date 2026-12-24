import fs from 'node:fs';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type {
  MediaStoragePort,
  SaveMediaInput,
  StoredMediaStream,
} from '../../domain/ports/media-storage.port';

function inferMimeFromExtension(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

@Injectable()
export class LocalDiskMediaStorage implements MediaStoragePort {
  private readonly baseDir: string;
  private readonly publicBaseUrl: string;

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    this.baseDir = path.resolve(process.cwd(), env.MEDIA_LOCAL_DIR);
    this.publicBaseUrl = env.MEDIA_PUBLIC_BASE_URL.replace(/\/+$/, '');
  }

  private resolveSafePath(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (
      !normalized ||
      normalized.includes('\0') ||
      normalized.includes('..') ||
      path.isAbsolute(normalized)
    ) {
      throw new DomainError('FORBIDDEN', 'Caminho de midia invalido.');
    }

    const resolved = path.resolve(this.baseDir, normalized);
    const relative = path.relative(this.baseDir, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new DomainError('FORBIDDEN', 'Caminho de midia invalido.');
    }
    return resolved;
  }

  async save(input: SaveMediaInput): Promise<void> {
    const targetPath = this.resolveSafePath(input.key);
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.promises.writeFile(targetPath, input.buffer);
  }

  async get(key: string): Promise<StoredMediaStream | null> {
    const targetPath = this.resolveSafePath(key);
    try {
      const stat = await fs.promises.stat(targetPath);
      if (!stat.isFile()) {
        return null;
      }
      return {
        stream: fs.createReadStream(targetPath),
        mimeType: inferMimeFromExtension(key),
        sizeBytes: stat.size,
      };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await fs.promises.rm(targetPath, { force: true });
  }

  getPublicUrl(key: string): string {
    const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
    return `${this.publicBaseUrl}/${normalized}`;
  }
}
