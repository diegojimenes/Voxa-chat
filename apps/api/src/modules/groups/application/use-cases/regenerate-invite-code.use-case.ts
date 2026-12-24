import type { RegenerateInviteResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { InviteCodeGeneratorPort } from '../../domain/ports/invite-code-generator.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';

export class RegenerateInviteCodeUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly clock: ClockPort,
    private readonly inviteCodeGenerator: InviteCodeGeneratorPort,
  ) {}

  async execute(
    userId: string,
    groupId: string,
  ): Promise<RegenerateInviteResponseDto> {
    const group = await this.groups.findById(groupId);
    if (!group) {
      throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    }

    const membership = await this.groups.findMembership(groupId, userId);
    if (!membership || membership.role !== 'OWNER') {
      throw new DomainError(
        'FORBIDDEN',
        'Apenas o dono do grupo pode regenerar o codigo de convite.',
      );
    }

    let inviteCode = this.inviteCodeGenerator.generate();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await this.groups.findByInviteCode(inviteCode);
      if (!existing) break;
      inviteCode = this.inviteCodeGenerator.generate();
    }

    await this.groups.updateInviteCode(groupId, inviteCode, this.clock.nowIso());
    return { inviteCode };
  }
}
