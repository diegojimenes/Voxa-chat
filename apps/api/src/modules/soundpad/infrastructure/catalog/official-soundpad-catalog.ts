export interface OfficialSoundpadEntry {
  readonly id: string;
  readonly label: string;
  readonly emoji: string;
  readonly filename: string;
  readonly durationMs: number;
  readonly createdAt: string;
}

export const OFFICIAL_SOUNDPAD_PACK: readonly OfficialSoundpadEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    label: 'Airhorn',
    emoji: '📣',
    filename: 'voxa-airhorn.wav',
    durationMs: 950,
    createdAt: '2026-12-24T00:00:01.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    label: 'Ba-dum-tss',
    emoji: '🥁',
    filename: 'voxa-badumtss.wav',
    durationMs: 1200,
    createdAt: '2026-12-24T00:00:02.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000203',
    label: 'Aplausos',
    emoji: '👏',
    filename: 'voxa-aplausos.wav',
    durationMs: 1600,
    createdAt: '2026-12-24T00:00:03.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000204',
    label: 'GG!',
    emoji: '🏆',
    filename: 'voxa-gg.wav',
    durationMs: 1100,
    createdAt: '2026-12-24T00:00:04.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000205',
    label: 'Sino',
    emoji: '🔔',
    filename: 'voxa-sino.wav',
    durationMs: 1000,
    createdAt: '2026-12-24T00:00:05.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000206',
    label: 'Laser',
    emoji: '⚡',
    filename: 'voxa-laser.wav',
    durationMs: 700,
    createdAt: '2026-12-24T00:00:06.000Z',
  },
] as const;

export const OFFICIAL_SOUNDPAD_FILENAMES = new Set<string>(
  OFFICIAL_SOUNDPAD_PACK.map((item) => item.filename),
);
