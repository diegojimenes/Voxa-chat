export const MEDIA_TOKEN_PORT = Symbol('MEDIA_TOKEN_PORT');

export interface MediaTokenPort {
  sign(mediaKey: string): { token: string; expiresAtMs: number };
  verify(token: string, expectedMediaKey: string): boolean;
}
