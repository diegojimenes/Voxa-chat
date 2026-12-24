export const INVITATION_CODE_REPOSITORY = Symbol('INVITATION_CODE_REPOSITORY');

export interface InvitationCodeRepository {
  create(codeHash: string, createdAt: string): Promise<void>;
  createForUser(codeHash: string, createdAt: string, userId: string, limit: number): Promise<boolean>;
  countCreatedByUser(userId: string): Promise<number>;
  consume(codeHash: string, usedAt: string): Promise<boolean>;
}
