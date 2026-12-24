import { describe, expect, it, vi } from 'vitest';
import { SOUNDPAD_WS_EVENTS } from '@voxa/contracts';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import { SoundpadSound } from '../../domain/entities/soundpad-sound.entity';
import type { SoundpadAudioStoragePort } from '../../domain/ports/soundpad-audio-storage.port';
import type { SoundpadAudioValidatorPort } from '../../domain/ports/soundpad-audio-validator.port';
import type { SoundpadRoomPresencePort } from '../../domain/ports/soundpad-room-presence.port';
import type { SoundpadStreamTokenPort } from '../../domain/ports/soundpad-stream-token.port';
import type { SoundpadSoundRepository } from '../../domain/repositories/soundpad-sound.repository';
import { InMemorySoundpadCooldownStore } from '../../infrastructure/state/in-memory-soundpad-cooldown.store';
import { SoundpadDtoMapper } from '../services/soundpad-dto.mapper';
import { CleanupEmptyRoomSoundpadUseCase } from './cleanup-empty-room-soundpad.use-case';
import { DeleteSoundpadSoundUseCase } from './delete-soundpad-sound.use-case';
import { ListSoundpadSoundsUseCase } from './list-soundpad-sounds.use-case';
import { PlaySoundpadSoundUseCase } from './play-soundpad-sound.use-case';
import { UploadSoundpadSoundUseCase } from './upload-soundpad-sound.use-case';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const CHANNEL_ID = '33333333-3333-4333-8333-333333333333';
const OFFICIAL_ID = '00000000-0000-4000-8000-000000000201';
const PERSONAL_ID = '44444444-4444-4444-8444-444444444444';
const PLAYBACK_ID = '55555555-5555-4555-8555-555555555555';

describe('Soundpad use cases', () => {
  function setup() {
    let nowMs = 1_700_000_000_000;
    const clock: ClockPort = {
      now: () => new Date(nowMs),
      nowIso: () => new Date(nowMs).toISOString(),
      nowMs: () => nowMs,
    };
    const setNow = (ms: number) => {
      nowMs = ms;
    };
    const items = new Map<string, SoundpadSound>();
    items.set(
      OFFICIAL_ID,
      SoundpadSound.create({
        id: OFFICIAL_ID,
        ownerId: null,
        label: 'Airhorn',
        emoji: '📣',
        mimeType: 'audio/wav',
        sizeBytes: 12000,
        durationMs: 950,
        storageKey: null,
        builtinAsset: 'voxa-airhorn.wav',
        createdAt: '2026-12-24T00:00:00.000Z',
      }),
    );

    const repo: SoundpadSoundRepository = {
      listOfficial: async () => [...items.values()].filter((s) => s.isOfficial),
      listByOwner: async (ownerId) => [...items.values()].filter((s) => s.ownerId === ownerId),
      countByOwner: async (ownerId) =>
        [...items.values()].filter((s) => s.ownerId === ownerId).length,
      findById: async (id) => items.get(id) ?? null,
      create: async (s) => {
        items.set(s.id, s);
        return s;
      },
      deleteById: async (id) => items.delete(id),
    };

    const tokens: SoundpadStreamTokenPort = {
      signRoomToken: ({ soundId }) => ({ token: `room-${soundId}`, expiresAtMs: nowMs + 60_000 }),
      signOwnerToken: ({ soundId }) => ({ token: `owner-${soundId}`, expiresAtMs: nowMs + 900_000 }),
      verify: () => ({ scope: 'room', soundId: PERSONAL_ID, channelId: CHANNEL_ID, exp: 9999999999 }),
    };

    const storage: SoundpadAudioStoragePort = {
      save: vi.fn(async ({ storageKey, buffer }) => ({ storageKey, sizeBytes: buffer.length })),
      stat: vi.fn(async () => ({ sizeBytes: 1000 })),
      openReadStream: vi.fn(async () => null),
      delete: vi.fn(async () => undefined),
    };

    const validator: SoundpadAudioValidatorPort = {
      validate: vi.fn(() => ({
        mimeType: 'audio/wav' as const,
        extension: 'wav' as const,
        sizeBytes: 1000,
        durationMs: 1200,
      })),
    };

    const ids: IdGeneratorPort = {
      generate: vi.fn(() => PERSONAL_ID),
    };

    const members = new Set<string>([`${CHANNEL_ID}:${USER_A}`]);
    const presence: SoundpadRoomPresencePort = {
      isUserInRoom: (ch, u) => members.has(`${ch}:${u}`),
    };

    const emitToVoiceRoom = vi.fn();
    const realtime = { emitToVoiceRoom } as unknown as RealtimeEmitterPort;
    const profiles: UserProfileReaderPort = {
      findPublicById: async (id) => ({
        id,
        username: 'diego',
        displayName: 'Diego',
        avatarUrl: null,
        online: true,
      }),
      findPublicByIds: async () => new Map(),
    };

    const cooldown = new InMemorySoundpadCooldownStore();
    const mapper = new SoundpadDtoMapper(tokens);

    return {
      setNow,
      items,
      repo,
      storage,
      validator,
      ids,
      members,
      emitToVoiceRoom,
      cooldown,
      list: new ListSoundpadSoundsUseCase(repo, mapper, 2, 1800),
      upload: new UploadSoundpadSoundUseCase(repo, validator, storage, mapper, ids, clock, 2),
      remove: new DeleteSoundpadSoundUseCase(repo, storage),
      play: new PlaySoundpadSoundUseCase(
        presence,
        repo,
        cooldown,
        mapper,
        realtime,
        profiles,
        { generate: () => PLAYBACK_ID },
        clock,
        1800,
      ),
      cleanup: new CleanupEmptyRoomSoundpadUseCase(cooldown),
    };
  }

  it('uploads, lists by scope, enforces max personal sounds and deletes owner-only', async () => {
    const s = setup();
    const created = await s.upload.execute(
      USER_A,
      { buffer: Buffer.alloc(1000) },
      { label: 'Meu Som', emoji: '🔥' },
    );
    expect(created.sound.audioUrl).toBe(`/api/v1/soundpad/sounds/${PERSONAL_ID}/audio?token=owner-${PERSONAL_ID}`);

    const all = await s.list.execute(USER_A, 'all');
    expect(all.officialCount).toBe(1);
    expect(all.personalCount).toBe(1);
    expect(all.items).toHaveLength(2);

    const mine = await s.list.execute(USER_A, 'mine');
    expect(mine.items).toHaveLength(1);

    // Second personal sound succeeds; third hits SOUNDPAD_LIMIT_REACHED (max = 2)
    vi.mocked(s.ids.generate).mockReturnValueOnce('66666666-6666-4666-8666-666666666666');
    await s.upload.execute(USER_A, { buffer: Buffer.alloc(1000) }, { label: 'Som 2' });
    await expect(
      s.upload.execute(USER_A, { buffer: Buffer.alloc(1000) }, { label: 'Som 3' }),
    ).rejects.toMatchObject({ code: 'SOUNDPAD_LIMIT_REACHED' });

    // Official and other-user deletes are forbidden
    await expect(s.remove.execute(USER_A, OFFICIAL_ID)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(s.remove.execute(USER_B, PERSONAL_ID)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await s.remove.execute(USER_A, PERSONAL_ID);
    expect(s.storage.delete).toHaveBeenCalledTimes(1);
    expect(s.items.has(PERSONAL_ID)).toBe(false);
  });

  it('enforces room presence, ownership, cooldown and room cleanup on play', async () => {
    const s = setup();
    await s.upload.execute(USER_A, { buffer: Buffer.alloc(1000) }, { label: 'Privado' });

    // Non-member rejected
    await expect(
      s.play.execute({ channelId: CHANNEL_ID, userId: USER_B, soundId: OFFICIAL_ID }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Member B cannot play Member A's private sound
    s.members.add(`${CHANNEL_ID}:${USER_B}`);
    await expect(
      s.play.execute({ channelId: CHANNEL_ID, userId: USER_B, soundId: PERSONAL_ID }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Member A plays personal sound -> room token broadcast
    const ack = await s.play.execute({
      channelId: CHANNEL_ID,
      userId: USER_A,
      soundId: PERSONAL_ID,
    });
    expect(ack).toEqual({ playbackId: PLAYBACK_ID, cooldownMs: 1800 });
    expect(s.emitToVoiceRoom).toHaveBeenCalledWith(
      CHANNEL_ID,
      SOUNDPAD_WS_EVENTS.PLAYED,
      expect.objectContaining({
        playbackId: PLAYBACK_ID,
        channelId: CHANNEL_ID,
        sound: expect.objectContaining({
          id: PERSONAL_ID,
          audioUrl: `/api/v1/soundpad/sounds/${PERSONAL_ID}/audio?token=room-${PERSONAL_ID}`,
        }),
      }),
    );

    // Immediate replay hits cooldown
    await expect(
      s.play.execute({ channelId: CHANNEL_ID, userId: USER_A, soundId: OFFICIAL_ID }),
    ).rejects.toMatchObject({ code: 'SOUNDPAD_COOLDOWN_ACTIVE' });

    // Clearing empty room resets cooldown
    s.cleanup.execute(CHANNEL_ID);
    await expect(
      s.play.execute({ channelId: CHANNEL_ID, userId: USER_A, soundId: OFFICIAL_ID }),
    ).resolves.toMatchObject({ playbackId: PLAYBACK_ID });
  });
});
