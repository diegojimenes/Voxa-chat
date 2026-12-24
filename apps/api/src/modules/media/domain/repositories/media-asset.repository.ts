import type { MediaAsset } from '../entities/media-asset.entity';

export const MEDIA_ASSET_REPOSITORY = Symbol('MEDIA_ASSET_REPOSITORY');

export interface MediaAssetRepository {
  save(asset: MediaAsset): Promise<void>;
  findByKey(mediaKey: string): Promise<MediaAsset | null>;
  deleteByKey(mediaKey: string): Promise<void>;
  isReferencedByAnyContent(mediaKey: string): Promise<boolean>;
  listUnreferencedOlderThan(cutoffIso: string, limit?: number): Promise<string[]>;
}
