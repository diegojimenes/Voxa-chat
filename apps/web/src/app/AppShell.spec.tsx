import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../modules/auth/application/auth.context';
import type { AuthApi } from '../modules/auth/infrastructure/auth.api';
import { ThemeProvider } from '../shared/ui/theme.context';
import { AppRouter } from './router';

describe('AppShell, TopNav and ThemeProvider', () => {
  const sampleUser = {
    id: '11111111-1111-4111-8111-111111111111',
    username: 'diego_dev',
    displayName: 'Diego Dev',
    email: 'diego@voxa.dev',
    avatarUrl: null,
    online: true,
    createdAt: '2026-12-23T12:00:00.000Z',
  };

  afterEach(() => {
    document.documentElement.dataset.theme = 'dark';
  });

  it('navigates between Espaços, Mensagens and Feed, toggles Dark/Light Glass and edits user profile', async () => {
    const user = userEvent.setup();
    const updateProfileMock = vi.fn().mockResolvedValue({
      user: { ...sampleUser, displayName: 'Diego Senior' },
    });
    const logoutMock = vi.fn().mockResolvedValue(undefined);
    const fakeApi = {
      updateProfile: updateProfileMock,
      logout: logoutMock,
    } as unknown as AuthApi;

    render(
      <ThemeProvider initialTheme="dark">
        <MemoryRouter initialEntries={['/groups']}>
          <AuthProvider api={fakeApi} initialUser={sampleUser} initialToken="jwt-token">
            <AppRouter />
          </AuthProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByText('Diego Dev')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /grupos e canais/i })).toBeInTheDocument();

    // TopNav brand points to /feed and tabs follow order: Feed, Espaços, Mensagens
    expect(screen.getByRole('link', { name: /voxa — ir para o feed/i })).toHaveAttribute('href', '/feed');
    const navLinks = screen
      .getByRole('navigation', { name: /navegação principal/i })
      .querySelectorAll('a');
    expect(Array.from(navLinks).map((el) => el.textContent?.trim())).toEqual([
      'Feed',
      'Espaços',
      'Mensagens',
    ]);

    // Toggle Dark Glass -> Light Glass -> Dark Glass
    await user.click(screen.getByRole('button', { name: /alternar para modo claro/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(
      screen.getByRole('button', { name: /alternar para modo escuro/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /alternar para modo escuro/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Navigate TopNav tabs
    await user.click(screen.getByRole('link', { name: /mensagens/i }));
    expect(screen.getByRole('heading', { name: /mensagens diretas/i })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /^feed$/i }));
    expect(screen.getByRole('heading', { name: /feed da comunidade/i })).toBeInTheDocument();

    // Edit profile via TopNav user chip
    await user.click(screen.getByRole('button', { name: /abrir perfil/i }));
    const nameInput = screen.getByLabelText(/nome de exibição/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Diego Senior');
    await user.click(screen.getByRole('button', { name: /salvar alterações/i }));

    expect(updateProfileMock).toHaveBeenCalledWith({
      displayName: 'Diego Senior',
      avatarUrl: null,
    });
    expect(screen.getByText('Diego Senior')).toBeInTheDocument();
  });
});
