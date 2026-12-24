export const LOCAL_GIF_ASSETS_PORT = Symbol('LOCAL_GIF_ASSETS_PORT');

export interface LocalGifAssetStream {
  stream: NodeJS.ReadableStream;
  mimeType: 'image/gif';
  sizeBytes: number;
}

export interface LocalGifAssetsPort {
  getAsset(filename: string): Promise<LocalGifAssetStream | null>;
}
