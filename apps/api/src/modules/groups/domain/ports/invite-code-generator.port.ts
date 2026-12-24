export const INVITE_CODE_GENERATOR_PORT = Symbol('INVITE_CODE_GENERATOR_PORT');

export interface InviteCodeGeneratorPort {
  generate(): string;
}
