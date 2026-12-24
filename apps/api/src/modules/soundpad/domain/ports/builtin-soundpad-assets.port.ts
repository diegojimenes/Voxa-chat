export const BUILTIN_SOUNDPAD_ASSETS_PORT = Symbol('BUILTIN_SOUNDPAD_ASSETS_PORT');

export interface BuiltinSoundpadAssetInfo {
  filename: string;
  mimeType: 'audio/wav';
  sizeBytes: number;
}

export interface BuiltinSoundpadAssetStream extends BuiltinSoundpadAssetInfo {
  stream: unknown;
}

export interface BuiltinSoundpadAssetsPort {
  stat(filename: string): Promise<BuiltinSoundpadAssetInfo | null>;
  openReadStream(
    filename: string,
    range?: { start: number; end: number },
  ): Promise<BuiltinSoundpadAssetStream | null>;
}
