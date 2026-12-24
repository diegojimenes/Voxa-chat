export const STICKER_READER_PORT = Symbol('STICKER_READER_PORT');

export interface StickerView {
  id: string;
  packSlug: string;
  packName: string;
  label: string;
  url: string;
  mediaKey: string | null;
  ownerId: string | null;
  isOfficial: boolean;
  createdAt: string;
}

export interface StickerReaderPort {
  findById(stickerId: string): Promise<StickerView | null>;
}
