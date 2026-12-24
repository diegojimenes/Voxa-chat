import { describe, expect, it } from 'vitest';
import { SOUNDPAD_MAX_DURATION_MS, SOUNDPAD_MAX_SIZE_BYTES } from '@voxa/contracts';
import { SoundpadSound } from './soundpad-sound.entity';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const SOUND_ID = '33333333-3333-4333-8333-333333333333';

describe('SoundpadSound entity', () => {
  it('enforces official vs personal permissions and invariants', () => {
    const official = SoundpadSound.create({
      id: SOUND_ID,
      ownerId: null,
      label: '  Airhorn  ',
      emoji: '📣',
      mimeType: 'audio/wav',
      sizeBytes: 12000,
      durationMs: 950,
      storageKey: null,
      builtinAsset: 'voxa-airhorn.wav',
      createdAt: '2026-12-24T00:00:00.000Z',
    });

    expect(official.label).toBe('Airhorn');
    expect(official.isOfficial).toBe(true);
    expect(official.canBePlayedBy(USER_A)).toBe(true);
    expect(official.canBePlayedBy(USER_B)).toBe(true);
    expect(official.canBeDeletedBy(USER_A)).toBe(false);

    const personal = SoundpadSound.create({
      id: SOUND_ID,
      ownerId: USER_A,
      label: 'Meu Som',
      emoji: '   ',
      mimeType: 'audio/mpeg',
      sizeBytes: 8000,
      durationMs: 1500,
      storageKey: `soundpad/${USER_A}/${SOUND_ID}.mp3`,
      builtinAsset: null,
      createdAt: '2026-12-24T00:00:00.000Z',
    });

    expect(personal.isOfficial).toBe(false);
    expect(personal.emoji).toBeNull();
    expect(personal.canBePlayedBy(USER_A)).toBe(true);
    expect(personal.canBePlayedBy(USER_B)).toBe(false);
    expect(personal.canBeDeletedBy(USER_A)).toBe(true);
    expect(personal.canBeDeletedBy(USER_B)).toBe(false);
  });

  it('rejects invalid size, duration, label or mixed storage references', () => {
    expect(() =>
      SoundpadSound.create({
        id: SOUND_ID,
        ownerId: USER_A,
        label: 'Test',
        emoji: null,
        mimeType: 'audio/wav',
        sizeBytes: SOUNDPAD_MAX_SIZE_BYTES + 1,
        durationMs: 1000,
        storageKey: 'soundpad/u/a.wav',
        builtinAsset: null,
        createdAt: '2026-12-24T00:00:00.000Z',
      }),
    ).toThrow(/2 MB/);

    expect(() =>
      SoundpadSound.create({
        id: SOUND_ID,
        ownerId: USER_A,
        label: 'Test',
        emoji: null,
        mimeType: 'audio/wav',
        sizeBytes: 1024,
        durationMs: SOUNDPAD_MAX_DURATION_MS + 1,
        storageKey: 'soundpad/u/a.wav',
        builtinAsset: null,
        createdAt: '2026-12-24T00:00:00.000Z',
      }),
    ).toThrow(/10 segundos/);

    expect(() =>
      SoundpadSound.create({
        id: SOUND_ID,
        ownerId: null,
        label: 'Broken Official',
        emoji: null,
        mimeType: 'audio/wav',
        sizeBytes: 1024,
        durationMs: 1000,
        storageKey: 'soundpad/u/a.wav',
        builtinAsset: null,
        createdAt: '2026-12-24T00:00:00.000Z',
      }),
    ).toThrow(/asset inválida/);
  });
});
