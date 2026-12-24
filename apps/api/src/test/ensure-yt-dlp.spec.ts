import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(__dirname, '..', '..', 'scripts', 'ensure-yt-dlp.mjs');

describe('ensure-yt-dlp.mjs safety contract (no real download)', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'voxa-ytdlp-check-'));
    await mkdir(path.join(root, 'scripts'), { recursive: true });
    await copyFile(SCRIPT, path.join(root, 'scripts', 'ensure-yt-dlp.mjs'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('--check fails without downloading when binary is absent', () => {
    const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'ensure-yt-dlp.mjs'), '--check'], {
      shell: false,
      encoding: 'utf8',
      cwd: root,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('yt-dlp.exe ausente ou inválido');
  });

  it('uses official HTTPS release, SHA2-256SUMS, --version, shell:false and explicit modes', async () => {
    const source = await readFile(SCRIPT, 'utf8');
    expect(source).toContain('https://github.com/yt-dlp/yt-dlp/releases');
    expect(source).toContain('SHA2-256SUMS');
    expect(source).toContain("['--version']");
    expect(source).toContain('shell: false');
    expect(source).toContain("--check");
    expect(source).toContain("--force");
    expect(source).toContain('createHash(\'sha256\')');
    expect(source).not.toMatch(/winget|python|ffmpeg|remote-components|extractor-args|curl\s|powershell/i);
    expect(source).not.toContain('spawnSync(exePath, [\'--version\'], {\n    shell: true');
  });
});
