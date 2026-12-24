export const INVITATION_CODE_REPOSITORY = Symbol('INVITATION_CODE_REPOSITORY');

export interface InvitationCodeRepository {
  create(codeHash: string, createdAt: string): Promise<void>;
  consume(codeHash: string, usedAt: string): Promise<boolean>;
}
