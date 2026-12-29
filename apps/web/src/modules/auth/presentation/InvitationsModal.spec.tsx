import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '../infrastructure/auth.api';
import { InvitationsModal } from './InvitationsModal';

describe('InvitationsModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders via portal into document.body (outside header), shows quota, generates and copies an invite code', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'getMyInvitationQuota').mockResolvedValue({
      createdCount: 1,
      remainingCount: 3,
    });
    vi.spyOn(authApi, 'createMyInvitation').mockResolvedValue({
      code: 'ZUNIR-ABC123',
      createdCount: 2,
      remainingCount: 2,
    });
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const onClose = vi.fn();
    render(
      <header data-testid="glass-header">
        <InvitationsModal open={true} onClose={onClose} />
      </header>,
    );

    const dialog = await screen.findByRole('dialog', { name: /convidar amigos/i });
    const header = screen.getByTestId('glass-header');
    expect(dialog.parentElement).toBe(document.body);
    expect(header.contains(dialog)).toBe(false);

    expect(await screen.findByText(/1 de 4 usados/i)).toBeInTheDocument();
    expect(screen.getByText(/restam 3/i)).toBeInTheDocument();
    expect(screen.getByText(/nenhum código gerado nesta sessão/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /gerar convite/i }));

    expect(await screen.findByText('ZUNIR-ABC123')).toBeInTheDocument();
    expect(screen.getByText('Disponível')).toBeInTheDocument();
    expect(screen.getByText(/2 de 4 usados/i)).toBeInTheDocument();
    expect(screen.getByText(/restam 2/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /copiar código ZUNIR-ABC123/i }));
    expect(writeTextMock).toHaveBeenCalledWith('ZUNIR-ABC123');
    expect(screen.getByText('Copiado!')).toBeInTheDocument();
  });

  it('disables generate button when quota limit is reached and closes on Escape or backdrop click', async () => {
    vi.spyOn(authApi, 'getMyInvitationQuota').mockResolvedValue({
      createdCount: 4,
      remainingCount: 0,
    });

    const onClose = vi.fn();
    render(<InvitationsModal open={true} onClose={onClose} />);

    const limitBtn = await screen.findByRole('button', { name: /limite atingido/i });
    expect(limitBtn).toBeDisabled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole('dialog', { name: /convidar amigos/i });
    fireEvent.click(dialog);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  });
});
