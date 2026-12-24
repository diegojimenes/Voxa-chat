import { createHash, randomBytes } from 'node:crypto';
import type { CreateInvitationRequestDto, CreateInvitationResponseDto } from '@voxa/contracts';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { InvitationCodeRepository } from '../../domain/repositories/invitation-code.repository';

export class CreateInvitationsUseCase {
  constructor(private readonly invitations: InvitationCodeRepository, private readonly clock: ClockPort) {}

  async execute(input: CreateInvitationRequestDto): Promise<CreateInvitationResponseDto> {
    const codes: string[] = [];
    for (let i = 0; i < input.count; i += 1) {
      const code = randomBytes(24).toString('base64url');
      const hash = createHash('sha256').update(code).digest('hex');
      await this.invitations.create(hash, this.clock.nowIso());
      codes.push(code);
    }
    return { codes };
  }
}
