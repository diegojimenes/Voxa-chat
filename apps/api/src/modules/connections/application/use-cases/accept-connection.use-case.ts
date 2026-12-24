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

export class AcceptConnectionUseCase {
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
      throw new DomainError('FORBIDDEN', 'Você não tem permissão para aceitar esta conexão.');
    }

    const nowIso = this.clock.nowIso();
    const { connection, changed } = await this.unitOfWork.runInTransaction(() => {
      if (existing.status === 'ACCEPTED') {
        return { connection: existing, changed: false };
      }
      if (existing.status === 'PENDING') {
        if (existing.requesterId === actorUserId) {
          throw new DomainError(
            'FORBIDDEN',
            'Apenas o destinatário pode aceitar a solicitação.',
          );
        }
        const accepted = existing.accept(nowIso);
        this.connections.updateSync(accepted);
        return { connection: accepted, changed: true };
      }
      // DECLINED: only the user who declined may accept/unblock directly
      if (existing.declinedBy !== actorUserId) {
        throw new DomainError(
          'FORBIDDEN',
          'Apenas quem recusou a solicitação pode aceitá-la novamente.',
        );
      }
      const accepted = existing.accept(nowIso);
      this.connections.updateSync(accepted);
      return { connection: accepted, changed: true };
    });

    if (changed) {
      emitConnectionUpdatedEvent(this.realtime, connection);
    }

    const peerId = connection.getPeerId(actorUserId);
    const peer = (await this.userProfiles.findPublicById(peerId)) ?? {
      id: peerId,
      username: 'usuario',
      displayName: 'Usuario',
      avatarUrl: null,
      online: false,
    };

    return {
      connection: toConnectionDto(connection, actorUserId, peer),
    };
  }
}
