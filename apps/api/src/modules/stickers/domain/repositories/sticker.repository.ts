import type { StickerScope } from '@voxa/contracts';
import type { Sticker } from '../entities/sticker.entity';

export const STICKER_REPOSITORY = Symbol('STICKER_REPOSITORY');

export interface StickerRepository {
  listForUser(userId: string, scope: StickerScope): Promise<Sticker[]>;
  findById(stickerId: string): Promise<Sticker | null>;
  save(sticker: Sticker): Promise<void>;
  deleteById(stickerId: string): Promise<void>;
}
