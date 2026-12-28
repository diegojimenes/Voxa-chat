import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClientVersionController } from './client-version.controller';

describe('ClientVersionController', () => {
  const envKeys = [
    'VOXA_CLIENT_REQUIRED_VERSION',
    'VOXA_CLIENT_DOWNLOAD_URL',
    'VOXA_CLIENT_UPDATE_BLOCKING',
    'VOXA_TAURI_REQUIRED_VERSION',
    'VOXA_TAURI_DOWNLOAD_URL',
    'VOXA_TAURI_UPDATE_BLOCKING',
  ] as const;

  const originalEnv: Partial<Record<(typeof envKeys)[number], string>> = {};

  beforeEach(() => {
    for (const key of envKeys) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it('returns default VOXA_CLIENT_* values when client query is omitted or not tauri', () => {
    process.env.VOXA_CLIENT_REQUIRED_VERSION = '1.0.5';
    process.env.VOXA_CLIENT_DOWNLOAD_URL = 'https://voxa.example/rust-setup.exe';
    process.env.VOXA_CLIENT_UPDATE_BLOCKING = 'true';
    process.env.VOXA_TAURI_REQUIRED_VERSION = '0.9.5';

    const controller = new ClientVersionController();

    expect(controller.getVersion(undefined)).toEqual({
      requiredVersion: '1.0.5',
      downloadUrl: 'https://voxa.example/rust-setup.exe',
      blocking: true,
    });

    expect(controller.getVersion('rust')).toEqual({
      requiredVersion: '1.0.5',
      downloadUrl: 'https://voxa.example/rust-setup.exe',
      blocking: true,
    });
  });

  it('returns VOXA_TAURI_* values when client query is tauri (case-insensitive and trimmed)', () => {
    process.env.VOXA_CLIENT_REQUIRED_VERSION = '1.0.5';
    process.env.VOXA_TAURI_REQUIRED_VERSION = '0.9.5';
    process.env.VOXA_TAURI_DOWNLOAD_URL = 'https://voxa.example/tauri-setup.exe';
    process.env.VOXA_TAURI_UPDATE_BLOCKING = 'true';

    const controller = new ClientVersionController();

    expect(controller.getVersion('tauri')).toEqual({
      requiredVersion: '0.9.5',
      downloadUrl: 'https://voxa.example/tauri-setup.exe',
      blocking: true,
    });

    expect(controller.getVersion('  TAURI  ')).toEqual({
      requiredVersion: '0.9.5',
      downloadUrl: 'https://voxa.example/tauri-setup.exe',
      blocking: true,
    });
  });

  it('returns null defaults and blocking=false when env vars are unset', () => {
    const controller = new ClientVersionController();

    expect(controller.getVersion('tauri')).toEqual({
      requiredVersion: null,
      downloadUrl: null,
      blocking: false,
    });
  });
});
