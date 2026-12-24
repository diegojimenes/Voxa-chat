import type { PublicUserView } from '../entities/user.entity';

export const USER_PROFILE_READER_PORT = Symbol('USER_PROFILE_READER_PORT');

/**
 * Public read port exported by AuthModule so Wave 2B modules
 * (groups, messaging, voice, feed) can hydrate author/member profiles
 * without touching the users table or internal UserRepository directly.
 */
export interface UserProfileReaderPort {
  findPublicById(userId: string): Promise<PublicUserView | null>;
  findPublicByIds(userIds: string[]): Promise<Map<string, PublicUserView>>;
}
