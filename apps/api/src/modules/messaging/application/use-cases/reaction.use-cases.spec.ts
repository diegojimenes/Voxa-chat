import { describe, expect, it, vi } from 'vitest';
import { ToggleChannelReactionUseCase } from './toggle-channel-reaction.use-case';
import { ToggleDirectReactionUseCase } from './toggle-direct-reaction.use-case';

describe('message reaction use cases', () => {
  it('toggles a channel reaction only for a valid channel message', async () => {
    const reactions = {
      toggle: vi.fn().mockResolvedValue([{ emoji: '👍', count: 1, reactedByMe: true }]),
    };
    const access = { assertChannelAccess: vi.fn().mockResolvedValue({}) };
    const clock = { nowIso: () => '2026-12-25T12:00:00.000Z' };
    const messages = { findById: vi.fn().mockResolvedValue({ channelId: 'channel-1' }) };
    const useCase = new ToggleChannelReactionUseCase(
      reactions as never,
      access as never,
      clock as never,
      messages as never,
    );

    const result = await useCase.execute('user-1', 'channel-1', 'message-1', '👍');

    expect(result.reactions[0]?.reactedByMe).toBe(true);
    expect(reactions.toggle).toHaveBeenCalledWith(
      'CHANNEL',
      'message-1',
      'user-1',
      '👍',
      '2026-12-25T12:00:00.000Z',
    );
  });

  it('rejects reacting to a message from another channel or conversation', async () => {
    const reactions = { toggle: vi.fn() };
    const access = { assertChannelAccess: vi.fn().mockResolvedValue({}) };
    const clock = { nowIso: () => '2026-12-25T12:00:00.000Z' };
    const messages = { findById: vi.fn().mockResolvedValue({ channelId: 'other-channel' }) };
    const channelUseCase = new ToggleChannelReactionUseCase(
      reactions as never,
      access as never,
      clock as never,
      messages as never,
    );

    await expect(channelUseCase.execute('u1', 'channel-1', 'm1', '❤️')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(reactions.toggle).not.toHaveBeenCalled();

    const direct = new ToggleDirectReactionUseCase(
      reactions as never,
      {
        findConversationById: vi.fn().mockResolvedValue({ hasParticipant: () => true }),
        findById: vi.fn().mockResolvedValue({ conversationId: 'other-conversation' }),
      } as never,
      clock as never,
    );
    await expect(direct.execute('u1', 'conversation-1', 'm1', '😂')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
