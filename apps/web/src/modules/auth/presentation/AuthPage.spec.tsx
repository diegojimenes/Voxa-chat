import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../../shared/ui/theme.context';
import { AuthProvider } from '../application/auth.context';
import type { AuthApi } from '../infrastructure/auth.api';
import { AuthPage } from './AuthPage';
import { QUICKSTART_COMMANDS } from './components/LandingOpenSource';

describe('AuthPage (Liquid Glass)', () => {
  afterEach(() => {
    document.documentElement.dataset.theme = 'dark';
    vi.restoreAllMocks();
  });

  it('validates fields, toggles Dark/Light Glass and submits login credentials', async () => {
    const user = userEvent.setup();
    const loginMock = vi.fn().mockResolvedValue({
      accessToken: 'jwt-123',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        username: 'marina',
        displayName: 'Marina',
        email: 'marina@voxa.dev',
        avatarUrl: null,
        online: true,
        createdAt: '2026-12-23T12:00:00.000Z',
      },
    });
    const fakeApi = { login: loginMock } as unknown as AuthApi;

    render(
      <ThemeProvider initialTheme="dark">
        <AuthProvider api={fakeApi} initialUser={null}>
          <AuthPage />
        </AuthProvider>
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: /alternar para modo claro/i }));
    expect(document.documentElement.dataset.theme).toBe('light');

    await user.click(screen.getByRole('button', { name: /entrar no zunir/i }));
    expect(screen.getByText(/informe e-mail ou @username/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/e-mail ou @username/i), 'marina@voxa.dev');
    await user.type(screen.getByLabelText(/senha/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /entrar no zunir/i }));

    expect(loginMock).toHaveBeenCalledWith({
      identifier: 'marina@voxa.dev',
      password: 'Password123',
    });
  });

  it('switches to register tab and validates password length', async () => {
    const user = userEvent.setup();
    const fakeApi = { register: vi.fn() } as unknown as AuthApi;

    render(
      <ThemeProvider initialTheme="dark">
        <AuthProvider api={fakeApi} initialUser={null}>
          <AuthPage />
        </AuthProvider>
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('tab', { name: /criar conta/i }));
    await user.type(screen.getByLabelText(/nome de exibição/i), 'Lucas');
    await user.type(screen.getByLabelText(/@username/i), 'lucas_dev');
    await user.type(screen.getByLabelText(/e-mail/i), 'lucas@voxa.dev');
    await user.type(screen.getByLabelText(/senha/i), '1234');
    await user.click(screen.getByRole('button', { name: /criar conta/i }));

    expect(screen.getByText(/pelo menos 8 caracteres/i)).toBeInTheDocument();
  });

  it('renders open-source links with safe rel attributes, copies quickstart commands, and shows desktop downloads', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const fakeApi = { login: vi.fn() } as unknown as AuthApi;

    render(
      <ThemeProvider initialTheme="dark">
        <AuthProvider api={fakeApi} initialUser={null}>
          <AuthPage />
        </AuthProvider>
      </ThemeProvider>,
    );

    // Open-source & documentation links + MIT license
    expect(screen.getByText(/Open Source · MIT/i)).toBeInTheDocument();
    const charterLink = screen.getByRole('link', {
      name: /Estatuto & Colaboração com IA \(CHARTER\.md\)/i,
    });
    expect(charterLink).toHaveAttribute(
      'href',
      'https://github.com/diegojimenes/Zunir-Chat/blob/main/CHARTER.md',
    );
    expect(charterLink).toHaveAttribute('rel', 'noopener noreferrer');

    const contributingLink = screen.getByRole('link', {
      name: /Guia de Contribuição \(CONTRIBUTING\.md\)/i,
    });
    expect(contributingLink).toHaveAttribute('rel', 'noopener noreferrer');

    const archLink = screen.getByRole('link', {
      name: /Arquitetura do Monorepo \(ARCHITECTURE\.md\)/i,
    });
    expect(archLink).toHaveAttribute('rel', 'noopener noreferrer');

    // Quickstart copy button
    const copyBtn = screen.getByRole('button', { name: /copiar comandos do quickstart/i });
    await user.click(copyBtn);
    expect(writeTextMock).toHaveBeenCalledWith(QUICKSTART_COMMANDS);
    expect(screen.getByText('Copiado')).toBeInTheDocument();

    // Downloads section (Tauri Windows x64, Rust Beta Windows/Linux x64, Web, Releases)
    const tauriLink = screen.getByRole('link', {
      name: /baixar instalador tauri \(windows x64\)/i,
    });
    expect(tauriLink).toHaveAttribute(
      'href',
      'https://diegovps.tech/downloads/Zunir_0.9.5_x64-setup.exe',
    );

    const winLink = screen.getByRole('link', { name: /baixar \.exe \(windows x64\)/i });
    expect(winLink).toHaveAttribute(
      'href',
      'https://diegovps.tech/downloads/voxa-desktop-windows-x64.exe',
    );

    expect(screen.queryByText(/servidor conectado/i)).not.toBeInTheDocument();

    const linuxLink = screen.getByRole('link', { name: /baixar binário \(linux x64\)/i });
    expect(linuxLink).toHaveAttribute(
      'href',
      'https://diegovps.tech/downloads/voxa-desktop-linux-x64',
    );

    const releasesLink = screen.getByRole('link', { name: /github releases/i });
    expect(releasesLink).toHaveAttribute('href', 'https://github.com/diegojimenes/Zunir-Chat/releases');
    expect(releasesLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders the product screenshots gallery with safe external links and topbar anchor', () => {
    const fakeApi = { login: vi.fn() } as unknown as AuthApi;

    render(
      <ThemeProvider initialTheme="dark">
        <AuthProvider api={fakeApi} initialUser={null}>
          <AuthPage />
        </AuthProvider>
      </ThemeProvider>,
    );

    expect(screen.getByRole('link', { name: /^galeria$/i })).toHaveAttribute('href', '#galeria');
    expect(screen.getByRole('heading', { name: /o zunir em uso, tela por tela/i })).toBeInTheDocument();

    const expectedPaths = [
      '/screenshots/voice-music.jpg',
      '/screenshots/feed.jpg',
      '/screenshots/spaces-chat.jpg',
      '/screenshots/voice-soundpad.jpg',
      '/screenshots/direct-messages.jpg',
      '/screenshots/feed-comments.jpg',
      '/screenshots/feed-light.jpg',
    ];

    const gallerySection = document.getElementById('galeria');
    expect(gallerySection).not.toBeNull();

    const images = gallerySection!.querySelectorAll('img');
    expect(images).toHaveLength(7);
    expect(Array.from(images).map((img) => img.getAttribute('src'))).toEqual(expectedPaths);

    const galleryLinks = gallerySection!.querySelectorAll('a[target="_blank"]');
    expect(galleryLinks).toHaveLength(7);
    galleryLinks.forEach((link) => {
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  it('renders a dedicated login card without marketing landing sections in Tauri desktop runtime', () => {
    const fakeApi = { login: vi.fn() } as unknown as AuthApi;
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      value: {},
      configurable: true,
    });

    try {
      render(
        <ThemeProvider initialTheme="dark">
          <AuthProvider api={fakeApi} initialUser={null}>
            <AuthPage />
          </AuthProvider>
        </ThemeProvider>,
      );

      expect(screen.getByRole('img', { name: /^zunir$/i })).toHaveAttribute(
        'src',
        '/brand/zunir-horizontal-light.png',
      );
      expect(screen.getByRole('button', { name: /entrar no zunir/i })).toBeInTheDocument();
      expect(screen.getByText(/servidor conectado/i)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /baixar desktop/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/tudo que já roda no voxa hoje/i)).not.toBeInTheDocument();
    } finally {
      delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    }
  });
});
