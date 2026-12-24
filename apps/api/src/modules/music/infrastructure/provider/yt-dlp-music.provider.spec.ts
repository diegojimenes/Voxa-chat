import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import { YtDlpMusicProvider } from './yt-dlp-music.provider';

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock('node:child_process', () => ({
  spawn: spawnMock,
}));

const ID = 'dQw4w9WgXcQ';
const CANONICAL = `https://www.youtube.com/watch?v=${ID}`;

interface FakeChild extends EventEmitter {
  stdout: EventEmitter;
  stderr: EventEmitter;
  pid: number;
  exitCode: number | null;
  kill: ReturnType<typeof vi.fn>;
}

function makeChild(): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.pid = 4242;
  child.exitCode = null;
  child.kill = vi.fn(() => {
    child.exitCode = 1;
    child.emit('close', 1);
  });
  return child;
}

function finishChild(child: FakeChild, opts: { code?: number; stdout?: string; stderr?: string; error?: Error } = {}): void {
  setImmediate(() => {
    if (opts.error) {
      child.emit('error', opts.error);
      return;
    }
    if (opts.stdout) {
      child.stdout.emit('data', Buffer.from(opts.stdout));
    }
    if (opts.stderr) {
      child.stderr.emit('data', Buffer.from(opts.stderr));
    }
    child.exitCode = opts.code ?? 0;
    child.emit('close', opts.code ?? 0);
  });
}

function makeEnv(): EnvConfig {
  return {
    MUSIC_YTDLP_PATH: './bin/yt-dlp.exe',
    MUSIC_YTDLP_JS_RUNTIME: 'node',
    MUSIC_SEARCH_RESULT_LIMIT: 10,
    MUSIC_METADATA_TIMEOUT_MS: 20000,
    MUSIC_DOWNLOAD_TIMEOUT_MS: 90000,
    MUSIC_PROVIDER_CONCURRENCY: 2,
    MUSIC_MAX_TRACK_DURATION_SEC: 1200,
    MUSIC_MAX_AUDIO_BYTES: 67108864,
  } as EnvConfig;
}

describe('YtDlpMusicProvider (mocked spawn)', () => {
  let provider: YtDlpMusicProvider;

  beforeEach(() => {
    spawnMock.mockReset();
    provider = new YtDlpMusicProvider(makeEnv());
  });

  async function expectDomainCode(promise: Promise<unknown>, code: string): Promise<void> {
    await expect(promise).rejects.toMatchObject({ code });
  }

  it('parses search JSON and uses shell:false with canonical allowlisted argv', async () => {
    const child = makeChild();
    spawnMock.mockReturnValue(child);
    finishChild(child, {
      stdout: JSON.stringify({
        entries: [
          { id: ID, title: 'Song', channel: 'Artist', duration: 210 },
          { id: 'bad', title: 'Ignored' },
        ],
      }),
    });

    const results = await provider.search('artist song', {
      limit: 10,
      signal: new AbortController().signal,
    });
    expect(results).toEqual([
      {
        trackId: ID,
        title: 'Song',
        channelName: 'Artist',
        durationSec: 210,
        thumbnailUrl: `https://i.ytimg.com/vi/${ID}/mqdefault.jpg`,
      },
    ]);
    const [executable, args, options] = spawnMock.mock.calls[0] as [string, string[], Record<string, unknown>];
    expect(executable).toBe('./bin/yt-dlp.exe');
    expect(options.shell).toBe(false);
    expect(options.windowsHide).toBe(true);
    expect(args).toContain('--js-runtimes');
    expect(args[args.indexOf('--js-runtimes') + 1]).toBe('node');
    expect(args).toContain('--');
    expect(args[args.length - 1]).toBe('ytsearch10:artist song');
  });

  it('inspects canonical metadata with live/unavailable/duration flags', async () => {
    const child = makeChild();
    spawnMock.mockReturnValue(child);
    finishChild(child, {
      stdout: JSON.stringify({
        id: ID,
        title: 'Song',
        channel: 'Artist',
        duration: 180,
        live_status: 'not_live',
        availability: 'public',
      }),
    });
    const inspection = await provider.inspect(ID, { signal: new AbortController().signal });
    expect(inspection).toMatchObject({
      trackId: ID,
      isLive: false,
      isAvailable: true,
      durationSec: 180,
      canonicalUrl: CANONICAL,
    });
    const args = (spawnMock.mock.calls[0] as [string, string[]])[1];
    expect(args[args.length - 2]).toBe('--');
    expect(args[args.length - 1]).toBe(CANONICAL);
  });

  it('classifies blocked/CAPTCHA stderr as MUSIC_PROVIDER_UNAVAILABLE without leaking stderr', async () => {
    const child = makeChild();
    spawnMock.mockReturnValue(child);
    finishChild(child, {
      code: 1,
      stderr: "ERROR: Sign in to confirm you're not a bot (captcha) https://secret-url",
    });
    try {
      await provider.inspect(ID, { signal: new AbortController().signal });
      throw new Error('Expected failure');
    } catch (error) {
      expect((error as { code: string }).code).toBe('MUSIC_PROVIDER_UNAVAILABLE');
      expect((error as Error).message).not.toContain('secret-url');
      expect((error as Error).message).not.toContain('captcha');
    }
  });

  it.each([
    [{ code: 1, stderr: 'ERROR: Private video' }, 'MUSIC_TRACK_NOT_AVAILABLE'],
    [{ code: 1, stderr: 'ERROR: live event will begin' }, 'MUSIC_LIVESTREAM_UNSUPPORTED'],
    [{ code: 1, stderr: 'ERROR: File is larger than max-filesize' }, 'MUSIC_AUDIO_TOO_LARGE'],
    [{ code: 1, stderr: 'unexpected failure with secret details' }, 'MUSIC_PROVIDER_UNAVAILABLE'],
    [{ error: Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }) }, 'MUSIC_PROVIDER_UNAVAILABLE'],
  ])('classifies %j as %s', async (result, code) => {
    const child = makeChild();
    spawnMock.mockReturnValue(child);
    finishChild(child, result);
    await expectDomainCode(provider.inspect(ID, { signal: new AbortController().signal }), code);
  });

  it('maps invalid JSON to MUSIC_PROVIDER_UNAVAILABLE', async () => {
    const child = makeChild();
    spawnMock.mockReturnValue(child);
    finishChild(child, { stdout: 'not json' });
    await expectDomainCode(
      provider.inspect(ID, { signal: new AbortController().signal }),
      'MUSIC_PROVIDER_UNAVAILABLE',
    );
  });

  it('aborts the spawned process tree on signal cancellation', async () => {
    const child = makeChild();
    spawnMock.mockImplementation((executable: string) => {
      if (executable === 'taskkill') {
        return new EventEmitter();
      }
      return child;
    });
    const controller = new AbortController();
    const pending = provider.inspect(ID, { signal: controller.signal });
    await new Promise((r) => setImmediate(r));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'MusicLoadCancelledError' });
    expect(child.kill).toHaveBeenCalled();
  });
});
