import type { SearchUsersResponseDto, UserSuggestionsQueryDto } from '@voxa/contracts';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';

export class SuggestUsersUseCase {
  constructor(
    private readonly follows: UserFollowRepository,
    private readonly presence: PresenceReaderPort,
  ) {}

  async execute(
    viewerUserId: string,
    query: UserSuggestionsQueryDto,
  ): Promise<SearchUsersResponseDto> {
    const suggested = await this.follows.listSuggestions(viewerUserId, query.limit);
    const summaries = await this.follows.getSummariesForUsers(
      viewerUserId,
      suggested.map((u) => u.id),
    );

    return {
      items: suggested.map((user) => {
        const summary = summaries.get(user.id);
        return {
          ...user.toPublicView(this.presence.isOnline(user.id)),
          followersCount: summary?.followersCount ?? 0,
          followingCount: summary?.followingCount ?? 0,
          isFollowing: summary?.isFollowing ?? false,
        };
      }),
    };
  }
}
