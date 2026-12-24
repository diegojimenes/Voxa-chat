import type { MeResponseDto, UpdateProfileRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserConnectionReaderPort } from '../../../connections/domain/ports/user-connection-reader.port';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class UpdateProfileUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly presence: PresenceReaderPort,
    private readonly clock: ClockPort,
    private readonly follows?: UserFollowRepository,
    private readonly connections?: UserConnectionReaderPort,
  ) {}

  async execute(
    userId: string,
    input: UpdateProfileRequestDto,
  ): Promise<MeResponseDto> {
    const existing = await this.users.findById(userId);
    if (!existing) {
      throw new DomainError('UNAUTHORIZED', 'Usuario nao encontrado.');
    }

    const updated = existing.updateProfile({
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      bio: input.bio,
      nowIso: this.clock.nowIso(),
    });

    await this.users.update(updated);

    const [counts, connectionsCount] = await Promise.all([
      this.follows ? this.follows.getCounts(updated.id) : Promise.resolve({ followersCount: 0, followingCount: 0 }),
      this.connections ? this.connections.countAccepted(updated.id) : Promise.resolve(0),
    ]);

    return {
      user: {
        ...updated.toPrivateView(this.presence.isOnline(updated.id)),
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
        connectionsCount,
      },
    };
  }
}
