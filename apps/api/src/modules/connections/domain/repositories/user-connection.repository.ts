import type { UserConnection } from '../entities/user-connection.entity';

export const USER_CONNECTION_REPOSITORY = Symbol('USER_CONNECTION_REPOSITORY');

export interface UserConnectionRepository {
  findById(connectionId: string): Promise<UserConnection | null>;
  findByPair(user1: string, user2: string): Promise<UserConnection | null>;
  findByPairSync(user1: string, user2: string): UserConnection | null;
  listForUser(userId: string): Promise<UserConnection[]>;
  countAccepted(userId: string): Promise<number>;
  saveSync(connection: UserConnection): void;
  updateSync(connection: UserConnection): void;
  deleteByIdSync(connectionId: string): boolean;
}
