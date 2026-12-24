import { Inject, Injectable } from '@nestjs/common';
import type {
  UserConnectionReaderPort,
  UserConnectionRelationView,
} from '../../domain/ports/user-connection-reader.port';
import {
  USER_CONNECTION_REPOSITORY,
  type UserConnectionRepository,
} from '../../domain/repositories/user-connection.repository';

@Injectable()
export class UserConnectionReaderAdapter implements UserConnectionReaderPort {
  constructor(
    @Inject(USER_CONNECTION_REPOSITORY)
    private readonly connections: UserConnectionRepository,
  ) {}

  async areConnected(userAId: string, userBId: string): Promise<boolean> {
    if (userAId === userBId) return false;
    const record = await this.connections.findByPair(userAId, userBId);
    return record?.status === 'ACCEPTED';
  }

  countAccepted(userId: string): Promise<number> {
    return this.connections.countAccepted(userId);
  }

  async getRelationBetween(
    viewerUserId: string,
    targetUserId: string,
  ): Promise<UserConnectionRelationView> {
    if (viewerUserId === targetUserId) {
      return { connectionId: null, status: 'NONE', source: null };
    }
    const record = await this.connections.findByPair(viewerUserId, targetUserId);
    if (!record) {
      return { connectionId: null, status: 'NONE', source: null };
    }
    return {
      connectionId: record.id,
      status: record.getViewerStatus(viewerUserId),
      source: record.source,
    };
  }
}
