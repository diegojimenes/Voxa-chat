import type { SearchUsersQueryDto, SearchUsersResponseDto } from '@voxa/contracts';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserFollowReaderPort } from '../../domain/ports/user-follow-reader.port';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class SearchUsersUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly presence: PresenceReaderPort,
    private readonly followReader?: UserFollowReaderPort,
  ) {}

  async execute(
    requesterUserId: string,
    query: SearchUsersQueryDto,
  ): Promise<SearchUsersResponseDto> {
    const found = await this.users.search(
      query.q.trim().toLowerCase(),
      requesterUserId,
      query.limit,
    );

    const summaries = this.followReader
      ? await this.followReader.getSummariesForUsers(
          requesterUserId,
          found.map((u) => u.id),
        )
      : null;

    return {
      items: found.map((user) => {
        const base = user.toPublicView(this.presence.isOnline(user.id));
        if (!summaries) {
          return base;
        }
        const summary = summaries.get(user.id);
        return {
          ...base,
          followersCount: summary?.followersCount ?? 0,
          followingCount: summary?.followingCount ?? 0,
          isFollowing: summary?.isFollowing ?? false,
        };
      }),
    };
  }
}
