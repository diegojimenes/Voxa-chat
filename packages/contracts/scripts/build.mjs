import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const distDir = path.join(pkgRoot, 'dist');

// Ensure dist directories exist without deleting dist/ mid-build,
// avoiding ERR_MODULE_NOT_FOUND crashes in concurrent tsx watch processes.
fs.mkdirSync(path.join(distDir, 'esm'), { recursive: true });
fs.mkdirSync(path.join(distDir, 'cjs'), { recursive: true });

execSync('npx tsc -p tsconfig.json', { cwd: pkgRoot, stdio: 'inherit' });
execSync('npx tsc -p tsconfig.cjs.json', { cwd: pkgRoot, stdio: 'inherit' });

fs.writeFileSync(path.join(distDir, 'esm', 'package.json'), '{"type":"module"}\n', 'utf8');
fs.writeFileSync(path.join(distDir, 'cjs', 'package.json'), '{"type":"commonjs"}\n', 'utf8');
