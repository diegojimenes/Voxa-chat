import type { SearchUsersQueryDto, SearchUsersResponseDto } from '@voxa/contracts';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserRepository } from '../../domain/repositories/user.repository';

export class SearchUsersUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly presence: PresenceReaderPort,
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

    return {
      items: found.map((user) => user.toPublicView(this.presence.isOnline(user.id))),
    };
  }
}
