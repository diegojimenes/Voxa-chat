import type { MeResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class GetCurrentUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly presence: PresenceReaderPort,
  ) {}

  async execute(userId: string): Promise<MeResponseDto> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new DomainError('UNAUTHORIZED', 'Sessao invalida.');
    }

    return {
      user: user.toPrivateView(this.presence.isOnline(user.id)),
    };
  }
}
