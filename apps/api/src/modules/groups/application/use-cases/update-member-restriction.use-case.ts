import type { UpdateMemberRestrictionRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';

export class UpdateMemberRestrictionUseCase {
  constructor(private readonly groups: GroupRepository, private readonly clock: ClockPort) {}

  async execute(actorId: string, groupId: string, memberId: string, input: UpdateMemberRestrictionRequestDto): Promise<void> {
    const actor = await this.groups.findMembership(groupId, actorId);
    const target = await this.groups.findMembership(groupId, memberId);
    if (!actor || actor.role !== 'OWNER') throw new DomainError('FORBIDDEN', 'Apenas o dono pode restringir membros.');
    if (!target) throw new DomainError('MEMBER_NOT_FOUND', 'Membro nao encontrado neste espaco.');
    if (target.role === 'OWNER') throw new DomainError('CANNOT_MANAGE_OWNER', 'O dono nao pode ser restringido.');
    if (!this.groups.updateMemberRestriction) throw new DomainError('INTERNAL_SERVER_ERROR', 'Repositorio sem suporte a restricoes.');
    await this.groups.updateMemberRestriction(groupId, memberId, input.restricted ? new Date(this.clock.nowMs() + 24 * 60 * 60 * 1000).toISOString() : null);
  }
}
