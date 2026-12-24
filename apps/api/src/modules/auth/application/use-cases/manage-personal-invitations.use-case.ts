import { createHash, randomBytes } from 'node:crypto';
import type {
  CreatePersonalInvitationResponseDto,
  InvitationQuotaResponseDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { InvitationCodeRepository } from '../../domain/repositories/invitation-code.repository';

const PERSONAL_INVITATION_LIMIT = 4;

export class ManagePersonalInvitationsUseCase {
  constructor(
    private readonly invitations: InvitationCodeRepository,
    private readonly clock: ClockPort,
  ) {}

  async getQuota(userId: string): Promise<InvitationQuotaResponseDto> {
    const createdCount = await this.invitations.countCreatedByUser(userId);
    return { createdCount, remainingCount: Math.max(0, PERSONAL_INVITATION_LIMIT - createdCount) };
  }

  async createOne(userId: string): Promise<CreatePersonalInvitationResponseDto> {
    const code = randomBytes(24).toString('base64url');
    const codeHash = createHash('sha256').update(code).digest('hex');
    const created = await this.invitations.createForUser(
      codeHash,
      this.clock.nowIso(),
      userId,
      PERSONAL_INVITATION_LIMIT,
    );
    if (!created) {
      throw new DomainError('INVITE_LIMIT_REACHED', 'Você já gerou os 4 convites disponíveis.');
    }
    return { code, ...(await this.getQuota(userId)) };
  }
}
