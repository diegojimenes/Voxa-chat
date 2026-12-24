import type { ConnectionActionResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { UserConnectionRepository } from '../../domain/repositories/user-connection.repository';
import {
  emitConnectionUpdatedEvent,
  toConnectionDto,
} from '../connection-dto.helper';

export class DeclineConnectionUseCase {
  constructor(
    private readonly connections: UserConnectionRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async execute(
    actorUserId: string,
    connectionId: string,
  ): Promise<ConnectionActionResponseDto> {
    const existing = await this.connections.findById(connectionId);
    if (!existing) {
      throw new DomainError('CONNECTION_NOT_FOUND', 'Solicitação de conexão não encontrada.');
    }
    if (!existing.hasParticipant(actorUserId)) {
      throw new DomainError('FORBIDDEN', 'Você não tem permissão para recusar esta conexão.');
    }
    if (existing.status !== 'PENDING') {
      throw new DomainError(
        'CONFLICT',
        'Apenas solicitações pendentes podem ser recusadas.',
      );
    }
    if (existing.requesterId === actorUserId) {
      throw new DomainError(
        'FORBIDDEN',
        'Apenas o destinatário pode recusar a solicitação.',
      );
    }

    const nowIso = this.clock.nowIso();
    const declined = await this.unitOfWork.runInTransaction(() => {
      const next = existing.decline(actorUserId, nowIso);
      this.connections.updateSync(next);
      return next;
    });

    emitConnectionUpdatedEvent(this.realtime, declined);

    const peerId = declined.getPeerId(actorUserId);
    const peer = (await this.userProfiles.findPublicById(peerId)) ?? {
      id: peerId,
      username: 'usuario',
      displayName: 'Usuario',
      avatarUrl: null,
      online: false,
    };

    return {
      connection: toConnectionDto(declined, actorUserId, peer),
    };
  }
}
