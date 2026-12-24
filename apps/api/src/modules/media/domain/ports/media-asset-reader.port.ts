import type { MediaPurpose } from '@voxa/contracts';
import type { AllowedMediaMimeType } from './media-storage.port';

export const MEDIA_ASSET_READER_PORT = Symbol('MEDIA_ASSET_READER_PORT');

export interface MediaAssetView {
  mediaKey: string;
  ownerId: string;
  purpose: MediaPurpose;
  mimeType: AllowedMediaMimeType;
  sizeBytes: number;
  createdAt: string;
}

export interface MediaAssetReaderPort {
  findByKey(mediaKey: string): Promise<MediaAssetView | null>;
  getPublicUrl(mediaKey: string): string;
  deleteAssetRecord(mediaKey: string): Promise<void>;
  isReferenced(mediaKey: string): Promise<boolean>;
}
