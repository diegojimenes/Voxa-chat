import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Clean Architecture boundary checks', () => {
  const srcRoot = path.resolve(__dirname, '..');

  it('forbids framework, SQL, Socket.IO, Express and process.env inside domain/', () => {
    const allFiles = collectTsFiles(srcRoot).filter((f) =>
      f.replace(/\\/g, '/').includes('/domain/'),
    );
    expect(allFiles.length).toBeGreaterThan(0);

    const forbidden = [
      /@nestjs\//,
      /node:sqlite/,
      /node:child_process/,
      /node:fs/,
      /node:http/,
      /node:https/,
      /node:dns/,
      /socket\.io/,
      /['"]express['"]/,
      /process\.env/,
    ];

    for (const file of allFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
  });

  it('forbids infrastructure imports, framework imports and SQL inside application/', () => {
    const allFiles = collectTsFiles(srcRoot).filter((f) =>
      f.replace(/\\/g, '/').includes('/application/'),
    );
    expect(allFiles.length).toBeGreaterThan(0);

    const forbidden = [
      /@nestjs\//,
      /infrastructure\//,
      /node:sqlite/,
      /node:child_process/,
      /node:fs/,
      /socket\.io/,
      /['"]express['"]/,
      /process\.env/,
    ];

    for (const file of allFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of forbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
  });

  it('enforces music domain/application purity and layering', () => {
    const musicRoot = path.join(srcRoot, 'modules', 'music');
    const domainFiles = collectTsFiles(path.join(musicRoot, 'domain'));
    const applicationFiles = collectTsFiles(path.join(musicRoot, 'application'));
    expect(domainFiles.length).toBeGreaterThan(0);
    expect(applicationFiles.length).toBeGreaterThan(0);

    const musicDomainForbidden = [
      /@nestjs\//,
      /node:child_process/,
      /node:fs/,
      /['"]express['"]/,
      /socket\.io/,
      /process\.env/,
      /infrastructure\//,
      /application\//,
    ];
    const musicApplicationForbidden = [
      /@nestjs\//,
      /node:child_process/,
      /node:fs/,
      /['"]express['"]/,
      /socket\.io/,
      /process\.env/,
      /infrastructure\//,
    ];

    for (const file of domainFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of musicDomainForbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
    for (const file of applicationFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of musicApplicationForbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
  });

  it('enforces soundpad domain/application purity and layering', () => {
    const soundpadRoot = path.join(srcRoot, 'modules', 'soundpad');
    const domainFiles = collectTsFiles(path.join(soundpadRoot, 'domain'));
    const applicationFiles = collectTsFiles(path.join(soundpadRoot, 'application'));
    expect(domainFiles.length).toBeGreaterThan(0);
    expect(applicationFiles.length).toBeGreaterThan(0);

    const soundpadDomainForbidden = [
      /@nestjs\//,
      /node:sqlite/,
      /node:child_process/,
      /node:fs/,
      /['"]express['"]/,
      /socket\.io/,
      /process\.env/,
      /infrastructure\//,
      /application\//,
      /presentation\//,
    ];
    const soundpadApplicationForbidden = [
      /@nestjs\//,
      /node:sqlite/,
      /node:child_process/,
      /node:fs/,
      /['"]express['"]/,
      /socket\.io/,
      /process\.env/,
      /infrastructure\//,
      /presentation\//,
    ];

    for (const file of domainFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of soundpadDomainForbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
    for (const file of applicationFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of soundpadApplicationForbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
  });

  it('enforces connections domain/application purity and layering', () => {
    const connectionsRoot = path.join(srcRoot, 'modules', 'connections');
    const domainFiles = collectTsFiles(path.join(connectionsRoot, 'domain'));
    const applicationFiles = collectTsFiles(path.join(connectionsRoot, 'application'));
    expect(domainFiles.length).toBeGreaterThan(0);
    expect(applicationFiles.length).toBeGreaterThan(0);

    const connDomainForbidden = [
      /@nestjs\//,
      /node:sqlite/,
      /node:fs/,
      /['"]express['"]/,
      /socket\.io/,
      /process\.env/,
      /infrastructure\//,
      /application\//,
      /presentation\//,
    ];
    const connAppForbidden = [
      /@nestjs\//,
      /node:sqlite/,
      /node:fs/,
      /['"]express['"]/,
      /socket\.io/,
      /process\.env/,
      /infrastructure\//,
      /presentation\//,
    ];

    for (const file of domainFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of connDomainForbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
    for (const file of applicationFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of connAppForbidden) {
        expect(pattern.test(content), `Forbidden ${pattern} found in ${file}`).toBe(
          false,
        );
      }
    }
  });
});
