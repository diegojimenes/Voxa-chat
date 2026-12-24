import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';

export class RemoveGroupMemberUseCase {
  constructor(private readonly groups: GroupRepository, private readonly realtime: RealtimeEmitterPort) {}

  async execute(actorId: string, groupId: string, memberId: string): Promise<void> {
    const group = await this.groups.findById(groupId);
    const actor = await this.groups.findMembership(groupId, actorId);
    const target = await this.groups.findMembership(groupId, memberId);
    if (!group) throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    if (!actor || actor.role !== 'OWNER') throw new DomainError('FORBIDDEN', 'Apenas o dono pode expulsar membros.');
    if (!target) throw new DomainError('MEMBER_NOT_FOUND', 'Membro nao encontrado neste espaco.');
    if (target.role === 'OWNER') throw new DomainError('CANNOT_MANAGE_OWNER', 'O dono nao pode ser expulso.');
    if (!await this.groups.removeMember(groupId, memberId)) throw new DomainError('MEMBER_NOT_FOUND', 'Membro nao encontrado neste espaco.');
    this.realtime.leaveUserSocketsFromRoom(memberId, `group:${groupId}`);
    const channels = await this.groups.listChannelsForGroup(groupId);
    for (const channel of channels) {
      this.realtime.leaveUserSocketsFromRoom(memberId, `channel:${channel.id}`);
      this.realtime.leaveUserSocketsFromRoom(memberId, `voice:${channel.id}`);
    }
  }
}
