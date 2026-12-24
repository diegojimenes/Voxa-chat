import type { PublicUserProfileResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { PresenceReaderPort } from '../../../../shared/domain/ports/presence-reader.port';
import type { UserConnectionReaderPort } from '../../../connections/domain/ports/user-connection-reader.port';
import type { UserFollowRepository } from '../../domain/repositories/user-follow.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';

export const DIRECT_CONVERSATION_LOOKUP_PORT = Symbol(
  'DIRECT_CONVERSATION_LOOKUP_PORT',
);

export interface DirectConversationLookupPort {
  findConversationIdByPair(user1: string, user2: string): Promise<string | null>;
}

export class GetPublicProfileUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly follows: UserFollowRepository,
    private readonly presence: PresenceReaderPort,
    private readonly connections?: UserConnectionReaderPort,
    private readonly dmLookup?: DirectConversationLookupPort,
  ) {}

  async execute(
    viewerUserId: string,
    rawUsername: string,
  ): Promise<PublicUserProfileResponseDto> {
    const normalized = rawUsername.trim().toLowerCase().replace(/^@+/, '');
    if (!normalized) {
      throw new DomainError('USER_NOT_FOUND', 'Usuário não encontrado.');
    }

    const user = await this.users.findByUsername(normalized);
    if (!user) {
      throw new DomainError('USER_NOT_FOUND', 'Usuário não encontrado.');
    }

    const isSelf = user.id === viewerUserId;

    const [
      counts,
      connectionsCount,
      isFollowing,
      isFollowedBy,
      relation,
      dmConversationId,
    ] = await Promise.all([
      this.follows.getCounts(user.id),
      this.connections ? this.connections.countAccepted(user.id) : Promise.resolve(0),
      isSelf ? Promise.resolve(false) : this.follows.isFollowing(viewerUserId, user.id),
      isSelf ? Promise.resolve(false) : this.follows.isFollowing(user.id, viewerUserId),
      !isSelf && this.connections
        ? this.connections.getRelationBetween(viewerUserId, user.id)
        : Promise.resolve({ connectionId: null, status: 'NONE' as const, source: null }),
      !isSelf && this.dmLookup
        ? this.dmLookup.findConversationIdByPair(viewerUserId, user.id)
        : Promise.resolve(null),
    ]);

    return {
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        online: this.presence.isOnline(user.id),
        createdAt: user.createdAt,
        followersCount: counts.followersCount,
        followingCount: counts.followingCount,
        connectionsCount,
        isFollowing,
      },
      relationship: {
        isSelf,
        isFollowing,
        isFollowedBy,
        connectionStatus: relation.status,
        connectionId: relation.connectionId,
        connectionSource: relation.source,
        dmConversationId,
      },
    };
  }
}
