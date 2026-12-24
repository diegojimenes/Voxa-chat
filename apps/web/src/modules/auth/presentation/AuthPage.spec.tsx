import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../../shared/ui/theme.context';
import { AuthProvider } from '../application/auth.context';
import type { AuthApi } from '../infrastructure/auth.api';
import { AuthPage } from './AuthPage';

describe('AuthPage (Liquid Glass)', () => {
  afterEach(() => {
    document.documentElement.dataset.theme = 'dark';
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

    await user.click(screen.getByRole('button', { name: /entrar no voxa/i }));
    expect(screen.getByText(/informe e-mail ou @username/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/e-mail ou @username/i), 'marina@voxa.dev');
    await user.type(screen.getByLabelText(/senha/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /entrar no voxa/i }));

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
});
