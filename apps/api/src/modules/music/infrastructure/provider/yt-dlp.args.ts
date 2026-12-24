import type { SpawnOptions } from 'node:child_process';

export interface YtDlpArgsConfig {
  executablePath: string;
  jsRuntime: string;
  searchResultLimit: number;
}

const COMMON_OPTIONS = [
  '--ignore-config',
  '--no-playlist',
  '--no-progress',
  '--no-warnings',
  '--no-cache-dir',
  '--socket-timeout',
  '15',
  '--retries',
  '2',
  '--extractor-retries',
  '2',
  '--js-runtimes',
] as const;

export function sanitizeSearchQuery(query: string): string {
  const cleaned = query.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (cleaned.length < 2 || cleaned.length > 120) {
    throw new Error('Invalid yt-dlp search query');
  }
  return cleaned;
}

function withCommon(config: YtDlpArgsConfig): string[] {
  return [...COMMON_OPTIONS, config.jsRuntime];
}

export function buildSearchArgs(
  config: YtDlpArgsConfig,
  limit: number,
  query: string,
): string[] {
  return [
    ...withCommon(config),
    '--flat-playlist',
    '--playlist-end',
    String(limit),
    '--skip-download',
    '--dump-single-json',
    '--',
    `ytsearch${limit}:${sanitizeSearchQuery(query)}`,
  ];
}

export function buildInspectArgs(
  config: YtDlpArgsConfig,
  canonicalUrl: string,
): string[] {
  return [
    ...withCommon(config),
    '--skip-download',
    '--dump-single-json',
    '--',
    canonicalUrl,
  ];
}

export function buildDownloadArgs(
  config: YtDlpArgsConfig,
  canonicalUrl: string,
  stagingDir: string,
  maxBytes: number,
): string[] {
  return [
    '--ignore-config',
    '--no-playlist',
    '--no-part',
    '--no-mtime',
    '--no-progress',
    '--no-warnings',
    '--no-cache-dir',
    '--restrict-filenames',
    '--windows-filenames',
    '--no-overwrites',
    '--socket-timeout',
    '15',
    '--retries',
    '2',
    '--extractor-retries',
    '2',
    '--js-runtimes',
    config.jsRuntime,
    '--max-filesize',
    String(maxBytes),
    '-f',
    'bestaudio[ext=m4a]/bestaudio[ext=webm]',
    '-P',
    stagingDir,
    '-o',
    'audio.%(ext)s',
    '--',
    canonicalUrl,
  ];
}

export function buildYtDlpSpawnOptions(): SpawnOptions {
  return {
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  };
}
