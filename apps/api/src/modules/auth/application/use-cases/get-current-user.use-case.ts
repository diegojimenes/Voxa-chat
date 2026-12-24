import type { MeResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserConnectionReaderPort } from '../../../connections/domain/ports/user-connection-reader.port';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class GetCurrentUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly presence: PresenceReaderPort,
    private readonly follows?: UserFollowRepository,
    private readonly connections?: UserConnectionReaderPort,
  ) {}

  async execute(userId: string): Promise<MeResponseDto> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new DomainError('UNAUTHORIZED', 'Sessao invalida.');
    }

    const [counts, connectionsCount] = await Promise.all([
      this.follows ? this.follows.getCounts(user.id) : Promise.resolve({ followersCount: 0, followingCount: 0 }),
      this.connections ? this.connections.countAccepted(user.id) : Promise.resolve(0),
    ]);

    return {
      user: {
        ...user.toPrivateView(this.presence.isOnline(user.id)),
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
        connectionsCount,
      },
    };
  }
}
