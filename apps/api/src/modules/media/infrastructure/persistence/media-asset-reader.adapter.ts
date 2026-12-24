import { Inject, Injectable } from '@nestjs/common';
import type {
  MediaAssetReaderPort,
  MediaAssetView,
} from '../../domain/ports/media-asset-reader.port';
import {
  MEDIA_STORAGE_PORT,
  type MediaStoragePort,
} from '../../domain/ports/media-storage.port';
import {
  MEDIA_TOKEN_PORT,
  type MediaTokenPort,
} from '../../domain/ports/media-token.port';
import {
  MEDIA_ASSET_REPOSITORY,
  type MediaAssetRepository,
} from '../../domain/repositories/media-asset.repository';

@Injectable()
export class MediaAssetReaderAdapter implements MediaAssetReaderPort {
  constructor(
    @Inject(MEDIA_ASSET_REPOSITORY)
    private readonly mediaAssets: MediaAssetRepository,
    @Inject(MEDIA_STORAGE_PORT)
    private readonly mediaStorage: MediaStoragePort,
    @Inject(MEDIA_TOKEN_PORT)
    private readonly mediaTokens: MediaTokenPort,
  ) {}

  async findByKey(mediaKey: string): Promise<MediaAssetView | null> {
    const asset = await this.mediaAssets.findByKey(mediaKey);
    if (!asset) return null;
    return {
      mediaKey: asset.mediaKey,
      ownerId: asset.ownerId,
      purpose: asset.purpose,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      createdAt: asset.createdAt,
    };
  }

  getPublicUrl(mediaKey: string): string {
    const base = this.mediaStorage.getPublicUrl(mediaKey);
    const { token } = this.mediaTokens.sign(mediaKey);
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}token=${encodeURIComponent(token)}`;
  }

  async deleteAssetRecord(mediaKey: string): Promise<void> {
    await this.mediaAssets.deleteByKey(mediaKey);
  }

  async isReferenced(mediaKey: string): Promise<boolean> {
    return this.mediaAssets.isReferencedByAnyContent(mediaKey);
  }
}
