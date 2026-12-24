import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserConnectionRepository } from '../../domain/repositories/user-connection.repository';
import { emitConnectionRemovedEvent } from '../connection-dto.helper';

export class RemoveConnectionUseCase {
  constructor(
    private readonly connections: UserConnectionRepository,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async execute(actorUserId: string, connectionId: string): Promise<void> {
    const existing = await this.connections.findById(connectionId);
    if (!existing) {
      throw new DomainError('CONNECTION_NOT_FOUND', 'Conexão não encontrada.');
    }
    if (!existing.hasParticipant(actorUserId)) {
      throw new DomainError('FORBIDDEN', 'Você não tem permissão para remover esta conexão.');
    }

    if (existing.status === 'PENDING') {
      if (existing.requesterId !== actorUserId) {
        throw new DomainError(
          'FORBIDDEN',
          'Use a opção recusar para rejeitar uma solicitação recebida.',
        );
      }
      if (existing.source === 'DM_REQUEST') {
        throw new DomainError(
          'CONFLICT',
          'Solicitações de mensagem direta não podem ser canceladas pelo remetente.',
        );
      }
    }

    if (existing.status === 'DECLINED') {
      throw new DomainError(
        'CONFLICT',
        'Esta solicitação já foi recusada.',
      );
    }

    await this.unitOfWork.runInTransaction(() => {
      this.connections.deleteByIdSync(existing.id);
    });

    emitConnectionRemovedEvent(this.realtime, existing, this.clock.nowIso());
  }
}
