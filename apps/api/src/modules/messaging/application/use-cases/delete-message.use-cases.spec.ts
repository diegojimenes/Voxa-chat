import { describe, expect, it, vi } from 'vitest';
import { DeleteChannelMessageUseCase } from './delete-channel-message.use-case';
import { DeleteDirectMessageUseCase } from './delete-direct-message.use-case';

describe('delete message use cases', () => {
  it('deletes a channel message only after checking channel access and author', async () => {
    const messages = { deleteById: vi.fn().mockResolvedValue(true) } as any;
    const access = { assertChannelAccess: vi.fn().mockResolvedValue({}) } as any;
    await new DeleteChannelMessageUseCase(messages, access).execute('u1', 'c1', 'm1');
    expect(access.assertChannelAccess).toHaveBeenCalledWith('c1', 'u1', 'TEXT');
    expect(messages.deleteById).toHaveBeenCalledWith('m1', 'u1');
  });

  it('rejects deleting a direct message when the user is not a participant', async () => {
    const messages = { findConversationById: vi.fn().mockResolvedValue(null), deleteById: vi.fn() } as any;
    await expect(new DeleteDirectMessageUseCase(messages).execute('u1', 'd1', 'm1')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(messages.deleteById).not.toHaveBeenCalled();
  });
});
