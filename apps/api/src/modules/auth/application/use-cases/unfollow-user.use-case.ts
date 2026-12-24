import type { FollowUserResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class UnfollowUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly follows: UserFollowRepository,
  ) {}

  async execute(
    followerUserId: string,
    targetUserId: string,
  ): Promise<FollowUserResponseDto> {
    const target = await this.users.findById(targetUserId);
    if (!target) {
      throw new DomainError('USER_NOT_FOUND', 'Usuário não encontrado.');
    }

    await this.follows.unfollow(followerUserId, targetUserId);
    const [counts, actorCounts] = await Promise.all([
      this.follows.getCounts(targetUserId),
      this.follows.getCounts(followerUserId),
    ]);

    return {
      userId: targetUserId,
      following: false,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
      actorFollowingCount: actorCounts.followingCount,
    };
  }
}
