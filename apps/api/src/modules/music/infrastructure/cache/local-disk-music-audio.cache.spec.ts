import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import type { MusicDownloadOutput } from '../../domain/ports/music-provider.port';
import { LocalDiskMusicAudioCache } from './local-disk-music-audio.cache';

const TRACK_A = 'dQw4w9WgXcQ';
const TRACK_B = 'aaaaaaaaaaa';

function makeEnv(cacheDir: string, overrides: Partial<EnvConfig> = {}): EnvConfig {
  return {
    MUSIC_CACHE_DIR: cacheDir,
    MUSIC_MAX_AUDIO_BYTES: 1024,
    MUSIC_CACHE_MAX_BYTES: 1024 * 1024,
    MUSIC_CACHE_TTL_MS: 60_000,
    MUSIC_CACHE_SWEEP_INTERVAL_MS: 3_600_000,
    ...overrides,
  } as EnvConfig;
}

async function fakeDownload(
  stagingDir: string,
  _signal: AbortSignal,
  bytes = 128,
  fileName: 'audio.m4a' | 'audio.webm' | 'evil.exe' = 'audio.m4a',
): Promise<MusicDownloadOutput> {
  const filePath = path.join(stagingDir, fileName);
  await writeFile(filePath, Buffer.alloc(bytes, 7));
  return {
    filePath,
    mimeType: fileName === 'audio.webm' ? 'audio/webm' : 'audio/mp4',
    sizeBytes: bytes,
  };
}

describe('LocalDiskMusicAudioCache', () => {
  let root: string;
  let cacheDir: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'voxa-music-cache-'));
    cacheDir = path.join(root, 'music-cache');
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('publishes atomically with meta.json and serves hit without a new download', async () => {
    const cache = new LocalDiskMusicAudioCache(makeEnv(cacheDir));
    await cache.onModuleInit();
    const download = vi.fn((dir: string, signal: AbortSignal) => fakeDownload(dir, signal));
    const prepared = await cache.prepare({
      trackId: TRACK_A,
      leaseOwnerId: 'channel-1',
      durationSec: 100,
      expectedDurationMs: 100_000,
      signal: new AbortController().signal,
      download,
    });

    expect(prepared.fileName).toBe('audio.m4a');
    expect(prepared.mimeType).toBe('audio/mp4');
    expect(prepared.sizeBytes).toBe(128);
    expect(download).toHaveBeenCalledTimes(1);
    expect((await stat(path.join(cacheDir, 'audio', TRACK_A, 'meta.json'))).isFile()).toBe(true);
    expect(await readdir(path.join(cacheDir, 'tmp'))).toEqual([]);

    const hit = await cache.prepare({
      trackId: TRACK_A,
      leaseOwnerId: 'channel-1',
      durationSec: 100,
      expectedDurationMs: 100_000,
      signal: new AbortController().signal,
      download,
    });
    expect(hit.filePath).toBe(prepared.filePath);
    expect(download).toHaveBeenCalledTimes(1);
    expect(await cache.resolve(TRACK_A)).toEqual(prepared);
    cache.onModuleDestroy();
  });

  it('uses single-flight for concurrent prepares of same track', async () => {
    const cache = new LocalDiskMusicAudioCache(makeEnv(cacheDir));
    await cache.onModuleInit();
    const download = vi.fn(async (dir: string, signal: AbortSignal) => {
      await new Promise((r) => setImmediate(r));
      return fakeDownload(dir, signal);
    });
    const calls = await Promise.all(
      ['channel-1', 'channel-2'].map((owner) =>
        cache.prepare({
          trackId: TRACK_A,
          leaseOwnerId: owner,
          durationSec: 100,
          expectedDurationMs: 100_000,
          signal: new AbortController().signal,
          download,
        }),
      ),
    );
    expect(download).toHaveBeenCalledTimes(1);
    expect(calls[0]?.filePath).toBe(calls[1]?.filePath);
    await cache.releaseRoom('channel-1');
    expect(await cache.resolve(TRACK_A)).not.toBeNull();
    cache.onModuleDestroy();
  });

  it('aborts staging and removes tmp dir when all waiters abort', async () => {
    const cache = new LocalDiskMusicAudioCache(makeEnv(cacheDir));
    await cache.onModuleInit();
    const controller = new AbortController();
    let downloadStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      downloadStarted = resolve;
    });
    const download = vi.fn(
      async (_dir: string, signal: AbortSignal): Promise<MusicDownloadOutput> => {
        downloadStarted();
        await new Promise<void>((_resolve, reject) => {
          if (signal.aborted) {
            reject(new Error('aborted'));
            return;
          }
          signal.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        });
        throw new Error('unreachable');
      },
    );

    const pending = cache.prepare({
      trackId: TRACK_A,
      leaseOwnerId: 'channel-1',
      durationSec: 100,
      expectedDurationMs: 100_000,
      signal: controller.signal,
      download,
    });
    await started;
    controller.abort();
    await expect(pending).rejects.toThrow('aborted');
    expect(await readdir(path.join(cacheDir, 'tmp'))).toEqual([]);
    cache.onModuleDestroy();
  });

  it('rejects oversized files and disallowed extensions', async () => {
    const cache = new LocalDiskMusicAudioCache(makeEnv(cacheDir, { MUSIC_MAX_AUDIO_BYTES: 100 }));
    await cache.onModuleInit();
    await expect(
      cache.prepare({
        trackId: TRACK_A,
        leaseOwnerId: 'channel-1',
        durationSec: 100,
        expectedDurationMs: 100_000,
        signal: new AbortController().signal,
        download: (dir, signal) => fakeDownload(dir, signal, 200),
      }),
    ).rejects.toThrow('Invalid staged audio size');

    await expect(
      cache.prepare({
        trackId: TRACK_B,
        leaseOwnerId: 'channel-1',
        durationSec: 100,
        expectedDurationMs: 100_000,
        signal: new AbortController().signal,
        download: (dir, signal) => fakeDownload(dir, signal, 50, 'evil.exe'),
      }),
    ).rejects.toThrow('Invalid staged audio file');
    expect(await readdir(path.join(cacheDir, 'tmp'))).toEqual([]);
    cache.onModuleDestroy();
  });

  it('protects leased entries from TTL/LRU and releaseRoom evicts only unleased entries', async () => {
    const cache = new LocalDiskMusicAudioCache(makeEnv(cacheDir));
    await cache.onModuleInit();
    const opts = {
      durationSec: 100,
      expectedDurationMs: 100_000,
      signal: new AbortController().signal,
      download: (dir: string, signal: AbortSignal) => fakeDownload(dir, signal),
    };
    await cache.prepare({ ...opts, trackId: TRACK_A, leaseOwnerId: 'channel-1' });
    await cache.prepare({ ...opts, trackId: TRACK_B, leaseOwnerId: 'channel-2' });

    const pruned = await cache.prune(Date.now() + 120_000);
    expect(pruned.removedEntries).toBe(0);

    await cache.releaseRoom('channel-1', { evictUnleased: true });
    expect(await cache.resolve(TRACK_A)).toBeNull();
    expect(await cache.resolve(TRACK_B)).not.toBeNull();

    cache.releaseLease(TRACK_B, 'channel-2');
    const pruned2 = await cache.prune(Date.now() + 120_000);
    expect(pruned2.removedEntries).toBe(1);
    expect(await cache.resolve(TRACK_B)).toBeNull();
    cache.onModuleDestroy();
  });

  it('enforces LRU byte budget and cleans orphan tmp on startup', async () => {
    const cache = new LocalDiskMusicAudioCache(
      makeEnv(cacheDir, { MUSIC_CACHE_MAX_BYTES: 200 }),
    );
    await cache.onModuleInit();
    const opts = {
      durationSec: 100,
      expectedDurationMs: 100_000,
      signal: new AbortController().signal,
      download: (dir: string, signal: AbortSignal) => fakeDownload(dir, signal, 128),
    };
    await cache.prepare({ ...opts, trackId: TRACK_A, leaseOwnerId: 'channel-1' });
    await new Promise((r) => setTimeout(r, 15));
    await cache.prepare({ ...opts, trackId: TRACK_B, leaseOwnerId: 'channel-1' });
    cache.releaseLease(TRACK_A, 'channel-1');
    cache.releaseLease(TRACK_B, 'channel-1');
    const result = await cache.prune();
    expect(result.removedEntries).toBe(1);

    await writeFile(path.join(cacheDir, 'tmp', 'orphan.bin'), 'x');
    const restarted = new LocalDiskMusicAudioCache(makeEnv(cacheDir));
    await restarted.onModuleInit();
    expect(await readdir(path.join(cacheDir, 'tmp'))).toEqual([]);
    expect(await restarted.resolve(TRACK_A)).toBeNull();
    expect(await restarted.resolve(TRACK_B)).not.toBeNull();
    restarted.onModuleDestroy();
    cache.onModuleDestroy();
  });
});
