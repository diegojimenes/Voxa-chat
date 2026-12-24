import type { FollowUserResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class FollowUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly follows: UserFollowRepository,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    followerUserId: string,
    targetUserId: string,
  ): Promise<FollowUserResponseDto> {
    if (followerUserId === targetUserId) {
      throw new DomainError(
        'SELF_FOLLOW_NOT_ALLOWED',
        'Você não pode seguir a si mesmo.',
      );
    }

    const target = await this.users.findById(targetUserId);
    if (!target) {
      throw new DomainError('USER_NOT_FOUND', 'Usuário não encontrado.');
    }

    await this.follows.follow(followerUserId, targetUserId, this.clock.nowIso());
    const [counts, actorCounts] = await Promise.all([
      this.follows.getCounts(targetUserId),
      this.follows.getCounts(followerUserId),
    ]);

    return {
      userId: targetUserId,
      following: true,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
      actorFollowingCount: actorCounts.followingCount,
    };
  }
}
