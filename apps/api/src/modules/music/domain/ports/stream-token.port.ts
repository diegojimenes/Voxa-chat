export const STREAM_TOKEN_PORT = Symbol('STREAM_TOKEN_PORT');

export interface StreamTokenServicePort {
  sign(input: { channelId: string; trackId: string }): { token: string; expiresAtMs: number };
  verify(
    token: string,
    expected: { channelId: string; trackId: string },
  ): { exp: number; expiresAtMs: number };
}
