import { MESSAGING_WS_EVENTS } from '@voxa/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelAccessPort } from '../../../shared/domain/ports/channel-access.port';
import type { ClockPort } from '../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../auth/domain/ports/user-profile-reader.port';
import type { ChannelMessageRepository } from '../domain/repositories/channel-message.repository';
import { SendChannelMessageUseCase } from './use-cases/send-channel-message.use-case';

describe('SendChannelMessageUseCase', () => {
  it('emits both channel:message:new to the channel room and channel:message:notify with previewText to the group room', async () => {
    const channelId = '11111111-1111-4111-8111-111111111111';
    const groupId = '22222222-2222-4222-8222-222222222222';
    const userId = '33333333-3333-4333-8333-333333333333';
    const messageId = '44444444-4444-4444-8444-444444444444';

    const saved: unknown[] = [];
    const repo = {
      save: vi.fn(async (msg) => {
        saved.push(msg);
      }),
      listByChannel: vi.fn(),
    } as unknown as ChannelMessageRepository;

    const channelAccess: ChannelAccessPort = {
      findChannelById: vi.fn(),
      assertChannelAccess: vi.fn().mockResolvedValue({
        id: channelId,
        groupId,
        name: 'geral',
        type: 'TEXT',
        maxParticipants: null,
      }),
    };

    const userProfiles: UserProfileReaderPort = {
      findPublicById: vi.fn().mockResolvedValue({
        id: userId,
        username: 'marina',
        displayName: 'Marina',
        avatarUrl: null,
        online: true,
      }),
      findPublicByIds: vi.fn(),
    };

    const idGenerator: IdGeneratorPort = { generate: () => messageId };
    const clock: ClockPort = {
      now: () => new Date('2026-12-23T12:00:00.000Z'),
      nowIso: () => '2026-12-23T12:00:00.000Z',
      nowMs: () => Date.parse('2026-12-23T12:00:00.000Z'),
    };

    const emitToChannel = vi.fn();
    const emitToGroup = vi.fn();
    const realtime = {
      emitToChannel,
      emitToGroup,
    } as unknown as RealtimeEmitterPort;

    const useCase = new SendChannelMessageUseCase(
      repo,
      channelAccess,
      userProfiles,
      idGenerator,
      clock,
      realtime,
    );

    const res = await useCase.execute(userId, {
      channelId,
      content: 'Alo galera!',
      clientTempId: 'tmp-1',
    });

    expect(saved).toHaveLength(1);
    expect(res.message.content).toBe('Alo galera!');
    expect(res.message.attachment).toBeNull();

    expect(emitToChannel).toHaveBeenCalledWith(
      channelId,
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NEW,
      {
        message: res.message,
        clientTempId: 'tmp-1',
      },
    );

    expect(emitToGroup).toHaveBeenCalledWith(
      groupId,
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION,
      {
        groupId,
        channelId,
        channelName: 'geral',
        previewText: 'Alo galera!',
        message: res.message,
      },
    );
  });
});
