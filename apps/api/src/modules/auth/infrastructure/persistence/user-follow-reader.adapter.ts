import { Inject, Injectable } from '@nestjs/common';
import type {
  UserFollowReaderPort,
  UserFollowSummary,
} from '../../domain/ports/user-follow-reader.port';
import {
  USER_FOLLOW_REPOSITORY,
  type UserFollowRepository,
} from '../../domain/repositories/user-follow.repository';

@Injectable()
export class UserFollowReaderAdapter implements UserFollowReaderPort {
  constructor(
    @Inject(USER_FOLLOW_REPOSITORY)
    private readonly follows: UserFollowRepository,
  ) {}

  getSummariesForUsers(
    viewerUserId: string,
    userIds: string[],
  ): Promise<Map<string, UserFollowSummary>> {
    return this.follows.getSummariesForUsers(viewerUserId, userIds);
  }
}
