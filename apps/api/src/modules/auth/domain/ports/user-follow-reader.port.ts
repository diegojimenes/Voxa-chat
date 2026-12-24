export const USER_FOLLOW_READER_PORT = Symbol('USER_FOLLOW_READER_PORT');

export interface UserFollowSummary {
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
}

export interface UserFollowReaderPort {
  getSummariesForUsers(
    viewerUserId: string,
    userIds: string[],
  ): Promise<Map<string, UserFollowSummary>>;
}
