import type { ConnectionActionResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import { UserConnection } from '../../domain/entities/user-connection.entity';
import type { UserConnectionRepository } from '../../domain/repositories/user-connection.repository';
import {
  emitConnectionUpdatedEvent,
  toConnectionDto,
} from '../connection-dto.helper';

export class RequestConnectionUseCase {
  constructor(
    private readonly connections: UserConnectionRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly declineCooldownMs: number,
  ) {}

  async execute(
    actorUserId: string,
    targetUserId: string,
  ): Promise<ConnectionActionResponseDto> {
    if (actorUserId === targetUserId) {
      throw new DomainError(
        'SELF_CONNECTION_NOT_ALLOWED',
        'Você não pode se conectar consigo mesmo.',
      );
    }

    const peer = await this.userProfiles.findPublicById(targetUserId);
    if (!peer) {
      throw new DomainError('USER_NOT_FOUND', 'Usuário não encontrado.');
    }

    const nowIso = this.clock.nowIso();
    const nowMs = this.clock.nowMs();

    const { connection, changed } = await this.unitOfWork.runInTransaction(() => {
      const existing = this.connections.findByPairSync(actorUserId, targetUserId);
      if (!existing) {
        const created = UserConnection.createPending({
          id: this.idGenerator.generate(),
          requesterId: actorUserId,
          targetUserId,
          source: 'CONNECTION',
          nowIso,
        });
        this.connections.saveSync(created);
        return { connection: created, changed: true };
      }

      if (existing.status === 'ACCEPTED') {
        return { connection: existing, changed: false };
      }

      if (existing.status === 'PENDING') {
        if (existing.requesterId === actorUserId) {
          return { connection: existing, changed: false };
        }
        // Mutual request automatically accepts
        const accepted = existing.accept(nowIso);
        this.connections.updateSync(accepted);
        return { connection: accepted, changed: true };
      }

      // DECLINED
      if (existing.declinedBy !== actorUserId) {
        const updatedAtMs = Date.parse(existing.updatedAt);
        const elapsed = Number.isFinite(updatedAtMs) ? nowMs - updatedAtMs : this.declineCooldownMs;
        if (elapsed < this.declineCooldownMs) {
          throw new DomainError(
            'CONNECTION_REQUEST_COOLDOWN',
            'Aguarde antes de enviar uma nova solicitação para este usuário.',
            { retryAfterMs: Math.max(1, Math.ceil(this.declineCooldownMs - elapsed)) },
          );
        }
      }

      const reopened = existing.reopenPending(actorUserId, 'CONNECTION', nowIso);
      this.connections.updateSync(reopened);
      return { connection: reopened, changed: true };
    });

    if (changed) {
      emitConnectionUpdatedEvent(this.realtime, connection);
    }

    return {
      connection: toConnectionDto(connection, actorUserId, peer),
    };
  }
}
