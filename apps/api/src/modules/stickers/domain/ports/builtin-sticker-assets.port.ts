export const BUILTIN_STICKER_ASSETS_PORT = Symbol('BUILTIN_STICKER_ASSETS_PORT');

export interface BuiltinStickerAssetStream {
  stream: NodeJS.ReadableStream;
  mimeType: string;
  sizeBytes: number;
}

export interface BuiltinStickerAssetsPort {
  getAsset(filename: string): Promise<BuiltinStickerAssetStream | null>;
  getPublicUrl(filename: string): string;
}
