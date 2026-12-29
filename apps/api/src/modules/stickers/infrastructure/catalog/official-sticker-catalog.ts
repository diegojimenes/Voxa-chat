export interface OfficialStickerSeedEntry {
  id: string;
  packSlug: string;
  packName: string;
  label: string;
  filename: string;
  createdAt: string;
}

export const OFFICIAL_STICKER_PACK: readonly OfficialStickerSeedEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'GG!',
    filename: 'voxa-gg.png',
    createdAt: '2026-01-01T00:00:01.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Foguete',
    filename: 'voxa-foguete.png',
    createdAt: '2026-01-01T00:00:02.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Joinha',
    filename: 'voxa-joinha.png',
    createdAt: '2026-01-01T00:00:03.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Coração',
    filename: 'voxa-coracao.png',
    createdAt: '2026-01-01T00:00:04.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000105',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Rindo',
    filename: 'voxa-riso.png',
    createdAt: '2026-01-01T00:00:05.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000106',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Fogo',
    filename: 'voxa-fogo.png',
    createdAt: '2026-01-01T00:00:06.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000107',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Aplausos',
    filename: 'voxa-aplausos.png',
    createdAt: '2026-01-01T00:00:07.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000108',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Café',
    filename: 'voxa-cafe.png',
    createdAt: '2026-01-01T00:00:08.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000109',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Uau!',
    filename: 'voxa-susto.png',
    createdAt: '2026-01-01T00:00:09.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000110',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Pensando',
    filename: 'voxa-pensando.png',
    createdAt: '2026-01-01T00:00:10.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000111',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Festa',
    filename: 'voxa-festa.png',
    createdAt: '2026-01-01T00:00:11.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000112',
    packSlug: 'voxa-oficial',
    packName: 'Zunir Oficial',
    label: 'Salve!',
    filename: 'voxa-salve.png',
    createdAt: '2026-01-01T00:00:12.000Z',
  },
];

export const OFFICIAL_STICKER_FILENAMES = new Set(
  OFFICIAL_STICKER_PACK.map((item) => item.filename),
);
