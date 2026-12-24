import type { User } from '../entities/user.entity';
import type { UserFollowSummary } from '../ports/user-follow-reader.port';

export const USER_FOLLOW_REPOSITORY = Symbol('USER_FOLLOW_REPOSITORY');

export interface UserFollowCounts {
  followersCount: number;
  followingCount: number;
}

export interface UserFollowRepository {
  follow(followerId: string, followingId: string, createdAt: string): Promise<void>;
  unfollow(followerId: string, followingId: string): Promise<void>;
  isFollowing(followerId: string, followingId: string): Promise<boolean>;
  getCounts(userId: string): Promise<UserFollowCounts>;
  getSummariesForUsers(
    viewerUserId: string,
    userIds: string[],
  ): Promise<Map<string, UserFollowSummary>>;
  listSuggestions(viewerUserId: string, limit: number): Promise<User[]>;
}
