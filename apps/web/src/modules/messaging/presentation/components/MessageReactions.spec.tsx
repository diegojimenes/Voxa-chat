import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MessageReactions } from './MessageReactions';

describe('MessageReactions', () => {
  it('shows counts and toggles an existing or quick reaction', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(
      <MessageReactions
        reactions={[{ emoji: '👍', count: 2, reactedByMe: true }]}
        onToggle={onToggle}
      />,
    );

    expect(screen.getByText('2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reagir com ❤️/i }));
    expect(onToggle).toHaveBeenCalledWith('❤️');
  });
});
