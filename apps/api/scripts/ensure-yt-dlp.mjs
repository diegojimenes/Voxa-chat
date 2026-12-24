#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BIN_DIR = resolve(__dirname, '..', 'bin');
const EXE_PATH = join(BIN_DIR, 'yt-dlp.exe');
const MAX_DOWNLOAD_BYTES = 128 * 1024 * 1024;
const RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases';
const VERSION = (process.env.YTDLP_VERSION || 'latest').trim();
const PINNED_SHA256 = (process.env.YTDLP_SHA256 || '').trim().toLowerCase();
const CHECK_ONLY = process.argv.includes('--check');
const FORCE = process.argv.includes('--force');

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function versionOutput(exePath) {
  const result = spawnSync(exePath, ['--version'], {
    shell: false,
    windowsHide: true,
    encoding: 'utf8',
    timeout: 5000,
  });
  if (result.error || result.status !== 0) {
    return null;
  }
  const version = (result.stdout || '').trim();
  if (!/^\d{4}\.\d{2}\.\d{2}(?:[.\w-]*)?$/.test(version)) {
    return null;
  }
  return version;
}

function matchesPinnedVersion(version) {
  if (!VERSION || VERSION === 'latest') {
    return true;
  }
  const normalized = VERSION.replace(/^v/, '');
  return version === normalized || version.startsWith(`${normalized}.`);
}

async function fileExists(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
}

async function fetchLimited(url) {
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ao baixar ${url}`);
  }
  const contentLength = Number(response.headers.get('content-length') || '0');
  if (contentLength > MAX_DOWNLOAD_BYTES) {
    throw new Error('Arquivo excede o limite de 128 MiB');
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > MAX_DOWNLOAD_BYTES) {
      throw new Error('Arquivo excede o limite de 128 MiB');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sha256Of(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function expectedSha256(sumsText) {
  for (const line of sumsText.split(/\r?\n/)) {
    const match = /^([a-fA-F0-9]{64})\s+(?:\*)?yt-dlp\.exe\s*$/.exec(line.trim());
    if (match) {
      return match[1].toLowerCase();
    }
  }
  throw new Error('Entrada yt-dlp.exe ausente em SHA2-256SUMS');
}

function releaseUrls() {
  return VERSION && VERSION !== 'latest'
    ? {
        exe: `${RELEASE_BASE}/download/${encodeURIComponent(VERSION)}/yt-dlp.exe`,
        sums: `${RELEASE_BASE}/download/${encodeURIComponent(VERSION)}/SHA2-256SUMS`,
      }
    : {
        exe: `${RELEASE_BASE}/latest/download/yt-dlp.exe`,
        sums: `${RELEASE_BASE}/latest/download/SHA2-256SUMS`,
      };
}

async function main() {
  if (!CHECK_ONLY) {
    await mkdir(BIN_DIR, { recursive: true });
  }

  if (!FORCE && (await fileExists(EXE_PATH))) {
    const version = versionOutput(EXE_PATH);
    if (version && matchesPinnedVersion(version)) {
      process.stdout.write(`yt-dlp já instalado: ${version}\n`);
      return;
    }
  }

  if (CHECK_ONLY) {
    fail('yt-dlp.exe ausente ou inválido. Execute: npm.cmd run ensure:yt-dlp');
    return;
  }

  const urls = releaseUrls();
  const tempDir = join(BIN_DIR, `.tmp-${process.pid}-${randomBytes(4).toString('hex')}`);
  const tempExe = join(tempDir, 'yt-dlp.exe');
  try {
    await mkdir(tempDir, { recursive: true });
    process.stdout.write('Baixando yt-dlp.exe e SHA2-256SUMS do repositório oficial...\n');
    const [exeBuffer, sumsBuffer] = await Promise.all([
      fetchLimited(urls.exe),
      fetchLimited(urls.sums),
    ]);
    const actualHash = sha256Of(exeBuffer);
    const expectedHash = expectedSha256(sumsBuffer.toString('utf8'));
    if (actualHash !== expectedHash) {
      throw new Error('Divergência de SHA-256; download descartado');
    }
    if (PINNED_SHA256 && actualHash !== PINNED_SHA256) {
      throw new Error('Divergência de SHA-256 em relação a YTDLP_SHA256 fixado; download descartado');
    }
    await writeFile(tempExe, exeBuffer);
    const version = versionOutput(tempExe);
    if (!version || !matchesPinnedVersion(version)) {
      throw new Error('Falha ao validar --version no binário baixado');
    }
    try {
      await rename(tempExe, EXE_PATH);
    } catch {
      throw new Error(
        'Não foi possível substituir bin/yt-dlp.exe; feche processos que estejam usando o arquivo e tente novamente.',
      );
    }
    process.stdout.write(`yt-dlp instalado: ${version}\n`);
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Falha desconhecida ao instalar yt-dlp');
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

void main();
