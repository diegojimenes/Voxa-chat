import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..');

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    return;
  }
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

const srcMigrations = path.join(
  apiRoot,
  'src',
  'shared',
  'infrastructure',
  'database',
  'sqlite',
  'migrations',
);
const distMigrations = path.join(
  apiRoot,
  'dist',
  'shared',
  'infrastructure',
  'database',
  'sqlite',
  'migrations',
);

fs.mkdirSync(distMigrations, { recursive: true });
for (const file of fs.readdirSync(srcMigrations)) {
  if (file.endsWith('.sql')) {
    fs.copyFileSync(path.join(srcMigrations, file), path.join(distMigrations, file));
  }
}

const srcAssets = path.join(apiRoot, 'assets');
const distAssets = path.join(apiRoot, 'dist', 'assets');
copyDirRecursive(srcAssets, distAssets);
