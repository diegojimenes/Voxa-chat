import { describe, expect, it } from 'vitest';
import {
  buildDownloadArgs,
  buildInspectArgs,
  buildSearchArgs,
  buildYtDlpSpawnOptions,
} from './yt-dlp.args';

const config = {
  executablePath: './bin/yt-dlp.exe',
  jsRuntime: 'node',
  searchResultLimit: 10,
};
const ID = 'dQw4w9WgXcQ';
const URL = `https://www.youtube.com/watch?v=${ID}`;

describe('yt-dlp.args', () => {
  it('builds safe search argv with -- before query', () => {
    const args = buildSearchArgs(config, 10, '-dangerous query');
    expect(args).toContain('--ignore-config');
    expect(args).toContain('--no-playlist');
    expect(args).toContain('--no-cache-dir');
    expect(args).toContain('--js-runtimes');
    expect(args[args.indexOf('--js-runtimes') + 1]).toBe('node');
    expect(args).toContain('--');
    expect(args[args.length - 1]).toBe('ytsearch10:-dangerous query');
    expect(args.join(' ')).not.toContain('--remote-components');
    expect(args.join(' ')).not.toContain('--exec');
    expect(args.join(' ')).not.toContain('--cookies');
  });

  it('builds inspect argv with canonical URL after --', () => {
    const args = buildInspectArgs(config, URL);
    expect(args[args.length - 2]).toBe('--');
    expect(args[args.length - 1]).toBe(URL);
    expect(args).toContain('--dump-single-json');
    expect(args).toContain('--skip-download');
  });

  it('builds download argv with fixed format, staging dir and no FFmpeg', () => {
    const args = buildDownloadArgs(config, URL, 'C:\\tmp\\staging', 67108864);
    expect(args).toContain('--max-filesize');
    expect(args[args.indexOf('--max-filesize') + 1]).toBe('67108864');
    expect(args).toContain('bestaudio[ext=m4a]/bestaudio[ext=webm]');
    expect(args).toContain('C:\\tmp\\staging');
    expect(args[args.length - 2]).toBe('--');
    expect(args[args.length - 1]).toBe(URL);
    expect(args.join(' ')).not.toContain('-x');
    expect(args.join(' ')).not.toContain('--audio-format');
    expect(args.join(' ')).not.toContain('--remote-components');
  });

  it('uses shell:false spawn options', () => {
    expect(buildYtDlpSpawnOptions()).toMatchObject({
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  });

  it('supports explicit node path runtime as a single argv', () => {
    const args = buildInspectArgs({ ...config, jsRuntime: 'node:C:\\Program Files\\nodejs\\node.exe' }, URL);
    expect(args[args.indexOf('--js-runtimes') + 1]).toBe('node:C:\\Program Files\\nodejs\\node.exe');
  });
});
