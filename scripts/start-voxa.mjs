#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  ftruncateSync,
  openSync,
  readFileSync,
  writeSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const API_DIR = join(ROOT, 'apps', 'api');
const IS_WIN = process.platform === 'win32';
const NPM_CLI_WIN = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

const args = new Set(process.argv.slice(2));
const FORCE_BUILD = args.has('--build');
const NO_OPEN = args.has('--no-open');
const WITH_TUNNEL = args.has('--tunnel');
const EXPOSE_LAN = args.has('--lan');
const CHECK_ONLY = args.has('--check');

function parsePort(rawValue, fallback) {
  const parsed = Number(rawValue || fallback);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Porta inválida: ${String(rawValue)}`);
  }
  return parsed;
}

const API_PORT = parsePort(process.env.PORT, 3101);
const WEB_PORT = parsePort(process.env.WEB_PORT, 5173);
const API_HEALTH_URL = `http://127.0.0.1:${API_PORT}/api/v1/health`;
const WEB_URL = `http://localhost:${WEB_PORT}`;

const children = [];
let shuttingDown = false;

function log(tag, message) {
  process.stdout.write(`[${tag}] ${message}\n`);
}

function logErr(tag, message) {
  process.stderr.write(`[${tag}] ${message}\n`);
}

function runNpmSyncOrFail(npmArgs, cwd, label) {
  log('SETUP', label);
  const cmd = IS_WIN ? process.execPath : 'npm';
  const cmdArgs = IS_WIN ? [NPM_CLI_WIN, ...npmArgs] : npmArgs;
  const res = spawnSync(cmd, cmdArgs, {
    cwd,
    stdio: 'inherit',
    shell: false,
  });
  if (res.error || res.status !== 0) {
    throw new Error(`Falha em "${label}" (exit ${res.status ?? 'erro'}).`);
  }
}

function checkNodeVersion() {
  const major = Number(process.versions.node.split('.')[0]);
  if (!Number.isFinite(major) || major < 22) {
    throw new Error(
      `Node.js 22+ é obrigatório (encontrado v${process.versions.node}). Atualize o Node.js e tente novamente.`,
    );
  }
  log('CHECK', `Node.js v${process.versions.node} OK`);
}

function ensureDependencies() {
  if (!existsSync(join(ROOT, 'node_modules'))) {
    runNpmSyncOrFail(['install'], ROOT, 'Instalando dependências do workspace (npm install)...');
  } else {
    log('CHECK', 'Dependências (node_modules) OK');
  }
}

function readOptionalFile(filePath) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function populateEnvSecrets(initialContent, secretKeys) {
  let content = initialContent;
  let changed = false;
  for (const key of secretKeys) {
    const lineRe = new RegExp(`^${key}=.*$`, 'm');
    const current = content.match(lineRe)?.[0].slice(key.length + 1).trim();
    if (current && !current.startsWith('troque-por-')) continue;
    const secret = randomBytes(32).toString('base64url');
    content = lineRe.test(content)
      ? content.replace(lineRe, () => `${key}=${secret}`)
      : `${content.trimEnd()}\n${key}=${secret}\n`;
    changed = true;
  }
  return { content, changed };
}

function ensureApiEnv() {
  const envPath = join(API_DIR, '.env');
  const examplePath = join(ROOT, '.env.example');

  let fd = null;
  try {
    fd = openSync(envPath, 'r+');
  } catch (err) {
    if (!(err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT')) {
      throw err;
    }
  }

  if (fd === null) {
    const template = readOptionalFile(examplePath);
    if (!template) return;

    const { content } = populateEnvSecrets(template, [
      'JWT_SECRET',
      'MUSIC_STREAM_TOKEN_SECRET',
      'SOUNDPAD_STREAM_TOKEN_SECRET',
      'MEDIA_TOKEN_SECRET',
      'INVITE_ADMIN_SECRET',
    ]);

    let createFd = null;
    try {
      createFd = openSync(envPath, 'wx', 0o600);
      writeSync(createFd, content, 0, 'utf8');
      log('SETUP', 'Criado apps/api/.env com segredos criptográficos aleatórios');
      return;
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'EEXIST') {
        log('CHECK', 'Configuração apps/api/.env OK');
        return;
      }
      throw err;
    } finally {
      if (createFd !== null) {
        closeSync(createFd);
      }
    }
  }

  try {
    const existing = readFileSync(fd, 'utf8');
    if (!existing) return;
    const { content, changed } = populateEnvSecrets(existing, ['INVITE_ADMIN_SECRET']);
    if (changed) {
      ftruncateSync(fd, 0);
      writeSync(fd, content, 0, 'utf8');
      log('SETUP', 'Segredo administrativo de convites gerado em apps/api/.env');
    } else {
      log('CHECK', 'Configuração apps/api/.env OK');
    }
  } finally {
    closeSync(fd);
  }
}

function ensureYtDlp() {
  if (!IS_WIN) {
    return;
  }
  const scriptPath = join(API_DIR, 'scripts', 'ensure-yt-dlp.mjs');
  if (!existsSync(scriptPath)) {
    return;
  }
  const check = spawnSync(process.execPath, [scriptPath, '--check'], {
    cwd: ROOT,
    stdio: 'pipe',
    encoding: 'utf8',
  });
  if (check.status === 0) {
    log('CHECK', (check.stdout || 'yt-dlp OK').trim());
    return;
  }
  log('SETUP', 'Baixando yt-dlp.exe oficial para o Voxa Música...');
  const dl = spawnSync(process.execPath, [scriptPath], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (dl.status !== 0) {
    logErr(
      'AVISO',
      'Não foi possível baixar yt-dlp.exe automaticamente agora. O Voxa vai subir normalmente, mas o Voxa Música precisará de apps/api/bin/yt-dlp.exe.',
    );
  }
}

function ensureBuild() {
  const contractsDist = join(ROOT, 'packages', 'contracts', 'dist', 'cjs', 'index.js');
  const apiDist = join(API_DIR, 'dist', 'main.js');
  if (FORCE_BUILD || !existsSync(contractsDist)) {
    runNpmSyncOrFail(['run', 'build:contracts'], ROOT, 'Compilando @voxa/contracts...');
  }
  if (FORCE_BUILD || !existsSync(apiDist)) {
    runNpmSyncOrFail(['run', 'build:api'], ROOT, 'Compilando @voxa/api...');
  }
  if (!FORCE_BUILD && existsSync(contractsDist) && existsSync(apiDist)) {
    log('CHECK', 'Builds de @voxa/contracts e @voxa/api OK (use --build para recompilar)');
  }
}

async function isHttpOk(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForHttpOk(url, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (shuttingDown) return false;
    if (await isHttpOk(url)) {
      log('READY', `${label} respondendo em ${url}`);
      return true;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error(`Tempo esgotado aguardando ${label} em ${url}`);
}

function pipePrefixed(stream, tag, isErr = false) {
  if (!stream) return;
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim().length > 0) {
        (isErr ? logErr : log)(tag, line);
      }
    }
  });
}

function spawnManaged(tag, command, commandArgs, cwd) {
  const child = spawn(command, commandArgs, {
    cwd,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push({ tag, child });
  pipePrefixed(child.stdout, tag, false);
  pipePrefixed(child.stderr, tag, true);
  child.on('exit', (code) => {
    if (!shuttingDown) {
      logErr(tag, `Processo encerrado inesperadamente (exit ${code ?? 'null'}).`);
    }
  });
  return child;
}

function openBrowser(url) {
  if (NO_OPEN) return;
  try {
    if (IS_WIN) {
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
        stdio: 'ignore',
        detached: true,
        shell: false,
      }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true, shell: false }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true, shell: false }).unref();
    }
  } catch {
    // Ignore browser launch errors in headless environments.
  }
}

function killTree(child) {
  if (!child || child.exitCode !== null || typeof child.pid !== 'number') return;
  if (IS_WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore already dead process.
    }
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('VOXA', 'Encerrando servidores...');
  for (const { child } of children) {
    killTree(child);
  }
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function main() {
  log('VOXA', 'Iniciando ambiente local do Voxa...');
  checkNodeVersion();
  ensureDependencies();
  ensureApiEnv();
  ensureYtDlp();
  ensureBuild();

  if (CHECK_ONLY) {
    log('VOXA', 'Verificação concluída com sucesso (--check).');
    return;
  }

  const apiAlreadyUp = await isHttpOk(API_HEALTH_URL);
  if (apiAlreadyUp) {
    log('API', `Já está rodando em http://localhost:${API_PORT}/api/v1 (reutilizando instância).`);
  } else {
    log('API', `Subindo API NestJS na porta ${API_PORT}...`);
    spawnManaged('API', process.execPath, ['dist/main.js'], API_DIR);
    await waitForHttpOk(API_HEALTH_URL, 'API', 30000);
  }

  const webAlreadyUp = await isHttpOk(`http://127.0.0.1:${WEB_PORT}/`);
  if (webAlreadyUp) {
    log('WEB', `Já está rodando em ${WEB_URL} (reutilizando instância).`);
  } else {
    log('WEB', `Subindo Frontend Vite na porta ${WEB_PORT}${EXPOSE_LAN ? ' (LAN --host)' : ' (127.0.0.1)'}...`);
    const viteArgs = [
      '--workspace=@voxa/web',
      'run',
      'dev',
      '--',
      ...(EXPOSE_LAN ? ['--host'] : ['--host', '127.0.0.1']),
      '--port',
      String(WEB_PORT),
    ];
    spawnManaged(
      'WEB',
      IS_WIN ? process.execPath : 'npm',
      IS_WIN ? [NPM_CLI_WIN, ...viteArgs] : viteArgs,
      ROOT,
    );
    await waitForHttpOk(`http://127.0.0.1:${WEB_PORT}/`, 'Frontend', 30000);
  }

  if (WITH_TUNNEL) {
    log(
      'AVISO',
      'Modo --tunnel ativo: sua instância local ficará temporariamente acessível pela Internet enquanto o túnel estiver aberto.',
    );
    const cfCheck = spawnSync('cloudflared', ['--version'], {
      stdio: 'ignore',
      shell: false,
    });
    if (cfCheck.status === 0) {
      log('TUNNEL', `Iniciando Cloudflare Quick Tunnel para ${WEB_URL}...`);
      spawnManaged('TUNNEL', 'cloudflared', ['tunnel', '--url', WEB_URL], ROOT);
    } else {
      logErr(
        'TUNNEL',
        'cloudflared não encontrado no PATH. Instale o cloudflared para usar --tunnel.',
      );
    }
  }

  log('VOXA', '===================================================');
  log('VOXA', `Voxa pronto em: ${WEB_URL}`);
  log('VOXA', `API ativa em:   http://localhost:${API_PORT}/api/v1`);
  if (children.length > 0) {
    log('VOXA', 'Pressione Ctrl+C nesta janela para encerrar tudo.');
  }
  log('VOXA', '===================================================');

  openBrowser(WEB_URL);

  if (children.length === 0) {
    return;
  }

  // Keep process alive until terminated or all spawned children exit.
  await new Promise(() => {});
}

main().catch((err) => {
  logErr('ERRO', err instanceof Error ? err.message : String(err));
  shutdown(1);
});
