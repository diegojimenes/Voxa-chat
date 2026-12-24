import { Inject, Injectable } from '@nestjs/common';
import {
  PRESENCE_READER_PORT,
  type PresenceReaderPort,
} from '../../../../shared/domain/ports/presence-reader.port';
import type { PublicUserView } from '../../domain/entities/user.entity';
import type { UserProfileReaderPort } from '../../domain/ports/user-profile-reader.port';
import { USER_REPOSITORY, type UserRepository } from '../../domain/repositories/user.repository';

@Injectable()
export class UserProfileReaderAdapter implements UserProfileReaderPort {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PRESENCE_READER_PORT) private readonly presence: PresenceReaderPort,
  ) {}

  async findPublicById(userId: string): Promise<PublicUserView | null> {
    const user = await this.users.findById(userId);
    if (!user) {
      return null;
    }
    return user.toPublicView(this.presence.isOnline(user.id));
  }

  async findPublicByIds(userIds: string[]): Promise<Map<string, PublicUserView>> {
    const uniqueIds = Array.from(new Set(userIds));
    const found = await this.users.findByIds(uniqueIds);
    const result = new Map<string, PublicUserView>();
    for (const user of found) {
      result.set(user.id, user.toPublicView(this.presence.isOnline(user.id)));
    }
    return result;
  }
}
