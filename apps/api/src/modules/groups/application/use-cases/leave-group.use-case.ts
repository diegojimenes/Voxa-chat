import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';

export class LeaveGroupUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async execute(userId: string, groupId: string): Promise<void> {
    const group = await this.groups.findById(groupId);
    if (!group) {
      throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    }

    const membership = await this.groups.findMembership(groupId, userId);
    if (!membership) {
      throw new DomainError('FORBIDDEN', 'Voce nao faz parte deste grupo.');
    }

    if (membership.role === 'OWNER') {
      throw new DomainError(
        'OWNER_CANNOT_LEAVE',
        'O dono do grupo nao pode sair sem transferir ou encerrar o grupo.',
      );
    }

    await this.groups.removeMember(groupId, userId);
    this.realtime.leaveUserSocketsFromRoom(userId, `group:${groupId}`);
  }
}
