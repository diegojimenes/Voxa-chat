export const MEDIA_STORAGE_PORT = Symbol('MEDIA_STORAGE_PORT');

export type AllowedMediaMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif';

export interface SaveMediaInput {
  key: string;
  buffer: Buffer;
  mimeType: AllowedMediaMimeType;
}

export interface StoredMediaStream {
  stream: NodeJS.ReadableStream;
  mimeType: string;
  sizeBytes: number;
}

export interface MediaStoragePort {
  save(input: SaveMediaInput): Promise<void>;
  get(key: string): Promise<StoredMediaStream | null>;
  delete(key: string): Promise<void>;
  getPublicUrl(key: string): string;
}
