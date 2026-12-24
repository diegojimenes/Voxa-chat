export const TOKEN_SERVICE_PORT = Symbol('TOKEN_SERVICE_PORT');

export interface TokenPayload {
  sub: string;
  username: string;
  jti?: string;
  exp?: number;
}

export interface TokenServicePort {
  sign(payload: TokenPayload): Promise<string>;
  verify(token: string): Promise<TokenPayload | null>;
  revoke?(jti: string, expSec?: number): void;
}
