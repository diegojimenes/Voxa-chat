import { spawn, type ChildProcess } from 'node:child_process';
import { stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import {
  isValidYouTubeVideoId,
  sanitizeMusicText,
  thumbnailUrlFor,
} from '../../domain/value-objects/youtube-video';
import type {
  MusicCandidate,
  MusicDownloadInput,
  MusicDownloadOutput,
  MusicProviderPort,
  MusicTrackInspection,
} from '../../domain/ports/music-provider.port';
import {
  buildDownloadArgs,
  buildInspectArgs,
  buildSearchArgs,
  buildYtDlpSpawnOptions,
} from './yt-dlp.args';
import {
  classifyYtDlpCategory,
  classifyYtDlpFailure,
  MUSIC_ERROR_MESSAGES,
  MusicLoadCancelledError,
  type YtDlpFailureInput,
} from './yt-dlp.error-classifier';

interface YtDlpRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  aborted: boolean;
  timedOut: boolean;
  overflow: boolean;
  spawnError?: Error;
}

const MAX_STDOUT_BYTES = 5 * 1024 * 1024;
const MAX_STDERR_BYTES = 256 * 1024;
const ALLOWED_AUDIO_FILES = new Set(['audio.m4a', 'audio.webm']);

function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (typeof pid !== 'number' || child.exitCode !== null) {
    return;
  }
  if (process.platform === 'win32') {
    const killer = spawn(
      'taskkill',
      ['/pid', String(pid), '/t', '/f'],
      { shell: false, windowsHide: true, stdio: 'ignore' },
    );
    killer.on('error', () => {
      child.kill('SIGKILL');
    });
    const fallback = setTimeout(() => {
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
    }, 1500);
    fallback.unref?.();
    child.once('exit', () => clearTimeout(fallback));
    return;
  }
  child.kill('SIGTERM');
  const fallback = setTimeout(() => {
    if (child.exitCode === null) {
      child.kill('SIGKILL');
    }
  }, 1500);
  fallback.unref?.();
  child.once('exit', () => clearTimeout(fallback));
}

@Injectable()
export class YtDlpMusicProvider implements MusicProviderPort {
  private readonly logger = new Logger(YtDlpMusicProvider.name);
  private activeProcesses = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(@Inject(ENV_CONFIG) private readonly env: EnvConfig) {}

  async search(
    query: string,
    options: { limit: number; signal: AbortSignal },
  ): Promise<MusicCandidate[]> {
    const args = buildSearchArgs(this.argsConfig(), options.limit, query);
    const result = await this.run(args, options.signal, this.env.MUSIC_METADATA_TIMEOUT_MS);
    this.ensureSuccess(result);

    const parsed = this.parseJson(result.stdout);
    const entries = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { entries?: unknown }).entries)
        ? ((parsed as { entries: unknown[] }).entries)
        : [];

    const candidates: MusicCandidate[] = [];
    for (const entry of entries) {
      if (typeof entry !== 'object' || entry === null) {
        continue;
      }
      const raw = entry as Record<string, unknown>;
      if (!isValidYouTubeVideoId(raw.id)) {
        continue;
      }
      const duration =
        typeof raw.duration === 'number' && Number.isInteger(raw.duration) && raw.duration > 0
          ? raw.duration
          : 0;
      candidates.push({
        trackId: raw.id,
        title: sanitizeMusicText(raw.title, 300, 'Sem título'),
        channelName: sanitizeMusicText(raw.channel ?? raw.uploader, 200, 'YouTube'),
        durationSec: duration,
        thumbnailUrl: thumbnailUrlFor(raw.id),
      });
      if (candidates.length >= options.limit) {
        break;
      }
    }
    return candidates;
  }

  async inspect(
    trackId: string,
    options: { signal: AbortSignal },
  ): Promise<MusicTrackInspection> {
    const canonicalUrl = `https://www.youtube.com/watch?v=${trackId}`;
    const args = buildInspectArgs(this.argsConfig(), canonicalUrl);
    const result = await this.run(args, options.signal, this.env.MUSIC_METADATA_TIMEOUT_MS);
    this.ensureSuccess(result);

    const parsed = this.parseJson(result.stdout);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw this.fail({ ...result, category: 'unavailable' });
    }
    const raw = parsed as Record<string, unknown>;
    const liveStatus = raw.live_status;
    const isLive =
      liveStatus === 'is_live' ||
      liveStatus === 'is_upcoming' ||
      raw.is_live === true;
    const availability = raw.availability;
    const isAvailable =
      (!availability || availability === 'public' || availability === 'unlisted') &&
      raw.id === trackId;

    const duration = raw.duration;
    return {
      trackId,
      title: sanitizeMusicText(raw.title, 300, 'Sem título'),
      channelName: sanitizeMusicText(raw.channel ?? raw.uploader, 200, 'YouTube'),
      durationSec:
        typeof duration === 'number' && Number.isFinite(duration) ? duration : 0,
      thumbnailUrl: thumbnailUrlFor(trackId),
      isLive,
      isAvailable,
      canonicalUrl,
    };
  }

  async downloadAudio(input: MusicDownloadInput): Promise<MusicDownloadOutput> {
    const canonicalUrl = `https://www.youtube.com/watch?v=${input.trackId}`;
    const args = buildDownloadArgs(
      this.argsConfig(),
      canonicalUrl,
      input.stagingDir,
      input.maxBytes,
    );
    const result = await this.run(args, input.signal, this.env.MUSIC_DOWNLOAD_TIMEOUT_MS);
    this.ensureSuccess(result);

    const entries = await readdir(input.stagingDir);
    const matches = entries.filter((name) => ALLOWED_AUDIO_FILES.has(name));
    if (matches.length !== 1) {
      throw this.fail({ ...result, category: 'unavailable' });
    }
    const fileName = matches[0] as 'audio.m4a' | 'audio.webm';
    const filePath = path.resolve(input.stagingDir, fileName);
    const stagingRoot = path.resolve(input.stagingDir);
    if (!filePath.startsWith(stagingRoot + path.sep)) {
      throw this.fail({ ...result, category: 'unavailable' });
    }
    const fileStat = await stat(filePath);
    if (fileStat.size <= 0 || fileStat.size > input.maxBytes) {
      throw this.fail({ ...result, category: fileStat.size > input.maxBytes ? 'too_large' : 'unavailable' });
    }
    return {
      filePath,
      mimeType: fileName === 'audio.m4a' ? 'audio/mp4' : 'audio/webm',
      sizeBytes: fileStat.size,
    };
  }

  private argsConfig() {
    return {
      executablePath: this.env.MUSIC_YTDLP_PATH,
      jsRuntime: this.env.MUSIC_YTDLP_JS_RUNTIME,
      searchResultLimit: this.env.MUSIC_SEARCH_RESULT_LIMIT,
    };
  }

  private async acquireSlot(signal: AbortSignal): Promise<void> {
    if (this.activeProcesses < this.env.MUSIC_PROVIDER_CONCURRENCY) {
      this.activeProcesses++;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const onAbort = (): void => {
        const index = this.waiters.indexOf(wait);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        reject(new MusicLoadCancelledError());
      };
      const wait = (): void => {
        signal.removeEventListener('abort', onAbort);
        this.activeProcesses++;
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(wait);
    });
  }

  private releaseSlot(): void {
    this.activeProcesses = Math.max(0, this.activeProcesses - 1);
    const next = this.waiters.shift();
    if (next) {
      next();
    }
  }

  private async run(
    args: string[],
    signal: AbortSignal,
    timeoutMs: number,
  ): Promise<YtDlpRunResult> {
    if (signal.aborted) {
      throw new MusicLoadCancelledError();
    }
    await this.acquireSlot(signal);

    return new Promise<YtDlpRunResult>((resolve) => {
      let stdout = '';
      let stderr = '';
      let aborted = false;
      let timedOut = false;
      let overflow = false;
      let spawnError: Error | undefined;
      let settled = false;

      const child = spawn(this.env.MUSIC_YTDLP_PATH, args, buildYtDlpSpawnOptions());

      const timeout = setTimeout(() => {
        if (settled) {
          return;
        }
        timedOut = true;
        killProcessTree(child);
      }, timeoutMs);
      timeout.unref?.();

      const finish = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        signal.removeEventListener('abort', onAbort);
        this.releaseSlot();
        resolve({
          stdout,
          stderr,
          exitCode: child.exitCode,
          aborted,
          timedOut,
          overflow,
          spawnError,
        });
      };

      const onAbort = (): void => {
        if (aborted) {
          return;
        }
        aborted = true;
        killProcessTree(child);
        // Wait for child close to clean up stdout/stderr handles.
      };

      signal.addEventListener('abort', onAbort, { once: true });

      child.stdout?.on('data', (chunk: Buffer) => {
        if (stdout.length >= MAX_STDOUT_BYTES) {
          overflow = true;
          killProcessTree(child);
          return;
        }
        stdout += chunk.toString('utf8').slice(0, MAX_STDOUT_BYTES - stdout.length);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length >= MAX_STDERR_BYTES) {
          overflow = true;
          killProcessTree(child);
          return;
        }
        stderr += chunk.toString('utf8').slice(0, MAX_STDERR_BYTES - stderr.length);
      });

      child.on('error', (error: Error) => {
        spawnError = error;
        finish();
      });
      child.on('close', (code: number | null) => {
        finish();
        void code;
      });
    });
  }

  private ensureSuccess(result: YtDlpRunResult): void {
    if (result.aborted && !result.timedOut) {
      throw new MusicLoadCancelledError();
    }
    if (result.exitCode !== 0) {
      throw this.fail(result);
    }
  }

  private parseJson(stdout: string): unknown {
    try {
      return JSON.parse(stdout) as unknown;
    } catch {
      throw new DomainError(
        'MUSIC_PROVIDER_UNAVAILABLE',
        MUSIC_ERROR_MESSAGES.MUSIC_PROVIDER_UNAVAILABLE,
      );
    }
  }

  private fail(
    result: YtDlpFailureInput & { category?: string },
  ): DomainError {
    const error = classifyYtDlpFailure(result);
    const category = classifyYtDlpCategory(result);
    if (category === 'blocked') {
      this.logger.warn('music.provider.blocked category=blocked');
    } else {
      this.logger.warn(`music.provider.unavailable category=${category}`);
    }
    return error;
  }
}
