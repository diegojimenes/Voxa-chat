import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type {
  MusicAudioCachePort,
  PreparedAudioFile,
} from '../../domain/ports/music-audio-cache.port';
import type { MusicDownloadOutput } from '../../domain/ports/music-provider.port';
import { isValidYouTubeVideoId } from '../../domain/value-objects/youtube-video';
import { MusicLoadCancelledError } from '../provider/yt-dlp.error-classifier';
import type { CacheEntry, CacheMetaFile, InflightDownload } from './music-cache.types';

const ALLOWED_FILES = new Set(['audio.m4a', 'audio.webm']);

function toPrepared(entry: CacheEntry): PreparedAudioFile {
  return {
    trackId: entry.trackId,
    filePath: entry.filePath,
    fileName: entry.fileName,
    mimeType: entry.mimeType,
    sizeBytes: entry.sizeBytes,
    durationSec: entry.durationSec,
  };
}

@Injectable()
export class LocalDiskMusicAudioCache
  implements MusicAudioCachePort, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(LocalDiskMusicAudioCache.name);
  private readonly rootDir: string;
  private readonly audioDir: string;
  private readonly tmpDir: string;
  private readonly entries = new Map<string, CacheEntry>();
  private readonly inflights = new Map<string, InflightDownload>();
  private sweepTimer?: NodeJS.Timeout;

  constructor(@Inject(ENV_CONFIG) private readonly env: EnvConfig) {
    this.rootDir = path.resolve(process.cwd(), env.MUSIC_CACHE_DIR);
    this.audioDir = path.join(this.rootDir, 'audio');
    this.tmpDir = path.join(this.rootDir, 'tmp');
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.audioDir, { recursive: true });
    await mkdir(this.tmpDir, { recursive: true });
    await this.loadFromDisk();
    await this.cleanTmp();
    this.sweepTimer = setInterval(() => {
      void this.prune().catch(() => undefined);
    }, this.env.MUSIC_CACHE_SWEEP_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = undefined;
    }
    for (const inflight of this.inflights.values()) {
      inflight.controller.abort();
    }
  }

  async prepare(input: {
    trackId: string;
    leaseOwnerId: string;
    durationSec: number;
    expectedDurationMs: number;
    signal: AbortSignal;
    download: (stagingDir: string, signal: AbortSignal) => Promise<MusicDownloadOutput>;
  }): Promise<PreparedAudioFile> {
    if (!isValidYouTubeVideoId(input.trackId)) {
      throw new MusicLoadCancelledError();
    }

    const existing = await this.getValidEntry(input.trackId);
    if (existing) {
      existing.lastAccessMs = Date.now();
      existing.leases.add(input.leaseOwnerId);
      return toPrepared(existing);
    }

    const inflight = this.inflights.get(input.trackId);
    if (inflight) {
      return this.waitForInflight(inflight, input.signal);
    }

    return this.startInflight(input);
  }

  async resolve(trackId: string): Promise<PreparedAudioFile | null> {
    const entry = await this.getValidEntry(trackId);
    if (!entry) {
      return null;
    }
    entry.lastAccessMs = Date.now();
    return toPrepared(entry);
  }

  acquireLease(trackId: string, leaseOwnerId: string): void {
    this.entries.get(trackId)?.leases.add(leaseOwnerId);
  }

  releaseLease(trackId: string, leaseOwnerId: string): void {
    this.entries.get(trackId)?.leases.delete(leaseOwnerId);
  }

  async releaseRoom(
    leaseOwnerId: string,
    options?: { evictUnleased?: boolean },
  ): Promise<void> {
    for (const entry of this.entries.values()) {
      entry.leases.delete(leaseOwnerId);
    }
    if (!options?.evictUnleased) {
      return;
    }
    for (const [trackId, entry] of this.entries.entries()) {
      if (entry.leases.size > 0 || this.inflights.has(trackId)) {
        continue;
      }
      this.entries.delete(trackId);
      await this.removeDirectory(path.dirname(entry.filePath), trackId);
    }
  }

  async prune(nowMs: number = Date.now()): Promise<{
    removedEntries: number;
    freedBytes: number;
  }> {
    let removedEntries = 0;
    let freedBytes = 0;
    const evictable = Array.from(this.entries.entries()).filter(
      ([trackId, entry]) =>
        entry.leases.size === 0 && !this.inflights.has(trackId),
    );

    for (const [trackId, entry] of evictable) {
      if (nowMs - entry.lastAccessMs >= this.env.MUSIC_CACHE_TTL_MS) {
        this.entries.delete(trackId);
        removedEntries++;
        freedBytes += entry.sizeBytes;
        await this.removeDirectory(path.dirname(entry.filePath), trackId);
      }
    }

    let totalBytes = Array.from(this.entries.values()).reduce(
      (sum, entry) => sum + entry.sizeBytes,
      0,
    );
    const lru = Array.from(this.entries.entries())
      .filter(([trackId, entry]) =>
        entry.leases.size === 0 && !this.inflights.has(trackId),
      )
      .sort((a, b) => a[1].lastAccessMs - b[1].lastAccessMs);

    for (const [trackId, entry] of lru) {
      if (totalBytes <= this.env.MUSIC_CACHE_MAX_BYTES) {
        break;
      }
      this.entries.delete(trackId);
      removedEntries++;
      freedBytes += entry.sizeBytes;
      totalBytes -= entry.sizeBytes;
      await this.removeDirectory(path.dirname(entry.filePath), trackId);
    }

    return { removedEntries, freedBytes };
  }

  private async waitForInflight(
    inflight: InflightDownload,
    signal: AbortSignal,
  ): Promise<PreparedAudioFile> {
    inflight.waiters++;
    return new Promise<PreparedAudioFile>((resolve, reject) => {
      const onAbort = (): void => {
        signal.removeEventListener('abort', onAbort);
        inflight.waiters = Math.max(0, inflight.waiters - 1);
        if (inflight.waiters === 0) {
          inflight.controller.abort();
        }
        reject(new MusicLoadCancelledError());
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      void inflight.promise.then(
        (prepared) => {
          signal.removeEventListener('abort', onAbort);
          resolve(prepared);
        },
        (error: unknown) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        },
      );
    });
  }

  private async startInflight(input: {
    trackId: string;
    leaseOwnerId: string;
    durationSec: number;
    expectedDurationMs: number;
    signal: AbortSignal;
    download: (stagingDir: string, signal: AbortSignal) => Promise<MusicDownloadOutput>;
  }): Promise<PreparedAudioFile> {
    const controller = new AbortController();
    const forwardAbort = (): void => controller.abort();
    input.signal.addEventListener('abort', forwardAbort, { once: true });

    const inflight: InflightDownload = {
      controller,
      waiters: 1,
      promise: Promise.resolve().then(() => this.downloadAndPublish(input, controller.signal)),
    };
    this.inflights.set(input.trackId, inflight);

    try {
      return await inflight.promise;
    } finally {
      input.signal.removeEventListener('abort', forwardAbort);
      if (this.inflights.get(input.trackId) === inflight) {
        this.inflights.delete(input.trackId);
      }
      void this.prune().catch(() => undefined);
    }
  }

  private async downloadAndPublish(
    input: {
      trackId: string;
      leaseOwnerId: string;
      durationSec: number;
      signal: AbortSignal;
      download: (stagingDir: string, signal: AbortSignal) => Promise<MusicDownloadOutput>;
    },
    signal: AbortSignal,
  ): Promise<PreparedAudioFile> {
    const stagingDir = path.join(this.tmpDir, randomUUID());
    await mkdir(stagingDir, { recursive: true });
    try {
      if (signal.aborted) {
        throw new MusicLoadCancelledError();
      }
      const output = await input.download(stagingDir, signal);
      const fileName = path.basename(output.filePath) as 'audio.m4a' | 'audio.webm';
      const resolved = path.resolve(output.filePath);
      if (!ALLOWED_FILES.has(fileName) || !resolved.startsWith(stagingDir + path.sep)) {
        throw new Error('Invalid staged audio file');
      }
      const fileStat = await stat(resolved);
      if (fileStat.size <= 0 || fileStat.size > this.env.MUSIC_MAX_AUDIO_BYTES) {
        throw new Error('Invalid staged audio size');
      }
      const mimeType = fileName === 'audio.m4a' ? 'audio/mp4' : 'audio/webm';
      const meta: CacheMetaFile = {
        trackId: input.trackId,
        fileName,
        mimeType,
        sizeBytes: fileStat.size,
        durationSec: input.durationSec,
        preparedAtMs: Date.now(),
      };
      await writeFile(
        path.join(stagingDir, 'meta.json'),
        JSON.stringify(meta),
        'utf8',
      );

      const targetDir = path.join(this.audioDir, input.trackId);
      let published = false;
      try {
        await rename(stagingDir, targetDir);
        published = true;
      } catch {
        // Another caller may have published the same track first; reuse if valid.
        const raced = await this.readEntryFromDir(input.trackId, targetDir);
        if (!raced) {
          throw new Error('Failed to publish staged audio');
        }
        const entry: CacheEntry = {
          ...raced,
          leases: new Set([input.leaseOwnerId]),
          lastAccessMs: Date.now(),
        };
        this.entries.set(input.trackId, entry);
        return toPrepared(entry);
      }

      if (!published) {
        throw new Error('Failed to publish staged audio');
      }
      const entry: CacheEntry = {
        trackId: input.trackId,
        filePath: path.join(targetDir, meta.fileName),
        fileName: meta.fileName,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        durationSec: meta.durationSec,
        preparedAtMs: meta.preparedAtMs,
        lastAccessMs: meta.preparedAtMs,
        leases: new Set([input.leaseOwnerId]),
      };
      this.entries.set(input.trackId, entry);
      return toPrepared(entry);
    } finally {
      await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async getValidEntry(trackId: string): Promise<CacheEntry | null> {
    const current = this.entries.get(trackId);
    if (!current) {
      return null;
    }
    try {
      const fileStat = await stat(current.filePath);
      if (fileStat.size <= 0) {
        throw new Error('Empty audio file');
      }
      return current;
    } catch {
      this.entries.delete(trackId);
      await this.removeDirectory(path.dirname(current.filePath), trackId);
      return null;
    }
  }

  private async loadFromDisk(): Promise<void> {
    const dirs = await readdir(this.audioDir, { withFileTypes: true });
    for (const dir of dirs) {
      if (!dir.isDirectory()) {
        continue;
      }
      const targetDir = path.join(this.audioDir, dir.name);
      const entry = isValidYouTubeVideoId(dir.name)
        ? await this.readEntryFromDir(dir.name, targetDir)
        : null;
      if (entry) {
        this.entries.set(entry.trackId, {
          ...entry,
          leases: new Set(),
          lastAccessMs: entry.preparedAtMs,
        });
      } else {
        await this.removeDirectory(targetDir, dir.name);
      }
    }
  }

  private async readEntryFromDir(
    trackId: string,
    targetDir: string,
  ): Promise<PreparedAudioFile & { preparedAtMs: number } | null> {
    try {
      const raw = await readFile(path.join(targetDir, 'meta.json'), 'utf8');
      const meta = JSON.parse(raw) as Partial<CacheMetaFile>;
      const validFileName =
        meta.fileName === 'audio.m4a' || meta.fileName === 'audio.webm'
          ? meta.fileName
          : null;
      if (
        meta.trackId !== trackId ||
        validFileName === null ||
        (validFileName === 'audio.m4a'
          ? meta.mimeType !== 'audio/mp4'
          : meta.mimeType !== 'audio/webm') ||
        typeof meta.sizeBytes !== 'number' ||
        meta.sizeBytes <= 0 ||
        typeof meta.preparedAtMs !== 'number'
      ) {
        return null;
      }
      const filePath = path.resolve(targetDir, validFileName);
      if (!filePath.startsWith(path.resolve(targetDir) + path.sep)) {
        return null;
      }
      const fileStat = await stat(filePath);
      if (fileStat.size !== meta.sizeBytes) {
        return null;
      }
      return {
        trackId,
        filePath,
        fileName: validFileName,
        mimeType: meta.mimeType as 'audio/mp4' | 'audio/webm',
        sizeBytes: meta.sizeBytes,
        durationSec: typeof meta.durationSec === 'number' ? meta.durationSec : 0,
        preparedAtMs: meta.preparedAtMs,
      };
    } catch {
      return null;
    }
  }

  private async cleanTmp(): Promise<void> {
    const entries = await readdir(this.tmpDir, { withFileTypes: true });
    for (const entry of entries) {
      await rm(path.join(this.tmpDir, entry.name), {
        recursive: true,
        force: true,
      }).catch(() => undefined);
    }
  }

  private async removeDirectory(dir: string, trackId: string): Promise<void> {
    try {
      await rm(dir, { recursive: true, force: true });
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : 'unknown';
      this.logger.warn(`music.cache.evict trackId=${trackId} category=${code}`);
    }
  }
}
