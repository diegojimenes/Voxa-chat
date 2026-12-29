import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const getClientVersionInfoMock = vi.fn();
const invokeMock = vi.fn();

vi.mock('../shared/infrastructure/client/client-update.api', () => ({
  getClientVersionInfo: () => getClientVersionInfoMock(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (cmd: string) => invokeMock(cmd),
}));

import { ClientUpdateBanner, isSemverOlder } from './ClientUpdateBanner';

describe('ClientUpdateBanner', () => {
  afterEach(() => {
    delete window.__TAURI_INTERNALS__;
    vi.clearAllMocks();
  });

  it('compares semver versions accurately', () => {
    expect(isSemverOlder('0.9.4', '0.9.5')).toBe(true);
    expect(isSemverOlder('0.9.5', '0.9.5')).toBe(false);
    expect(isSemverOlder('0.10.0', '0.9.5')).toBe(false);
    expect(isSemverOlder('1.0.0', '0.9.5')).toBe(false);
    expect(isSemverOlder('v0.9.4', 'v0.9.5')).toBe(true);
    expect(isSemverOlder('invalid', '0.9.5')).toBe(false);
  });

  it('does not render outside Tauri runtime', () => {
    const { container } = render(<ClientUpdateBanner />);
    expect(container.firstChild).toBeNull();
    expect(getClientVersionInfoMock).not.toHaveBeenCalled();
  });

  it('renders update banner with safe link when local Tauri version is older', async () => {
    window.__TAURI_INTERNALS__ = {};
    getClientVersionInfoMock.mockResolvedValue({
      requiredVersion: '0.9.5',
      downloadUrl: 'https://github.com/diegojimenes/Zunir-Chat/releases/latest',
      blocking: true,
    });
    invokeMock.mockResolvedValue('0.9.4');

    render(<ClientUpdateBanner />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('0.9.5');
    const link = screen.getByRole('link', { name: /baixar atualização/i });
    expect(link).toHaveAttribute('href', 'https://github.com/diegojimenes/Zunir-Chat/releases/latest');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('does not render when local version is newer or downloadUrl is unsafe', async () => {
    window.__TAURI_INTERNALS__ = {};
    getClientVersionInfoMock.mockResolvedValue({
      requiredVersion: '0.9.5',
      downloadUrl: 'javascript:alert(1)',
      blocking: false,
    });
    invokeMock.mockResolvedValue('0.9.4');

    const { container } = render(<ClientUpdateBanner />);
    await waitFor(() => expect(getClientVersionInfoMock).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });

  it('rejects remote plaintext http downloadUrl', async () => {
    window.__TAURI_INTERNALS__ = {};
    getClientVersionInfoMock.mockResolvedValue({
      requiredVersion: '0.9.5',
      downloadUrl: 'http://evil.example.com/setup.exe',
      blocking: false,
    });
    invokeMock.mockResolvedValue('0.9.4');

    const { container } = render(<ClientUpdateBanner />);
    await waitFor(() => expect(getClientVersionInfoMock).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });
});
