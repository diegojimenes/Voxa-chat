import type {
  ConnectionRecordState,
  ConnectionSource,
  ConnectionStatus,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';

export interface UserConnectionProps {
  id: string;
  userAId: string;
  userBId: string;
  requesterId: string;
  status: ConnectionRecordState;
  source: ConnectionSource;
  declinedBy: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
}

export function canonicalConnectionPair(
  user1: string,
  user2: string,
): [string, string] {
  if (user1 === user2) {
    throw new DomainError(
      'SELF_CONNECTION_NOT_ALLOWED',
      'Você não pode se conectar consigo mesmo.',
    );
  }
  return user1 < user2 ? [user1, user2] : [user2, user1];
}

export class UserConnection {
  private readonly props: UserConnectionProps;

  private constructor(props: UserConnectionProps) {
    this.props = props;
  }

  static createPending(input: {
    id: string;
    requesterId: string;
    targetUserId: string;
    source: ConnectionSource;
    nowIso: string;
  }): UserConnection {
    const [userAId, userBId] = canonicalConnectionPair(
      input.requesterId,
      input.targetUserId,
    );
    return new UserConnection({
      id: input.id,
      userAId,
      userBId,
      requesterId: input.requesterId,
      status: 'PENDING',
      source: input.source,
      declinedBy: null,
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
      acceptedAt: null,
    });
  }

  static rehydrate(props: UserConnectionProps): UserConnection {
    return new UserConnection({ ...props });
  }

  hasParticipant(userId: string): boolean {
    return this.props.userAId === userId || this.props.userBId === userId;
  }

  getPeerId(viewerUserId: string): string {
    return this.props.userAId === viewerUserId
      ? this.props.userBId
      : this.props.userAId;
  }

  getViewerStatus(viewerUserId: string): ConnectionStatus {
    if (this.props.status === 'ACCEPTED') {
      return 'CONNECTED';
    }
    if (this.props.status === 'PENDING') {
      return this.props.requesterId === viewerUserId
        ? 'PENDING_SENT'
        : 'PENDING_RECEIVED';
    }
    return 'NONE';
  }

  accept(nowIso: string): UserConnection {
    return new UserConnection({
      ...this.props,
      status: 'ACCEPTED',
      declinedBy: null,
      updatedAt: nowIso,
      acceptedAt: nowIso,
    });
  }

  decline(declinedByUserId: string, nowIso: string): UserConnection {
    return new UserConnection({
      ...this.props,
      status: 'DECLINED',
      declinedBy: declinedByUserId,
      updatedAt: nowIso,
      acceptedAt: null,
    });
  }

  reopenPending(
    requesterId: string,
    source: ConnectionSource,
    nowIso: string,
  ): UserConnection {
    return new UserConnection({
      ...this.props,
      requesterId,
      status: 'PENDING',
      source,
      declinedBy: null,
      updatedAt: nowIso,
      acceptedAt: null,
    });
  }

  get id(): string {
    return this.props.id;
  }

  get userAId(): string {
    return this.props.userAId;
  }

  get userBId(): string {
    return this.props.userBId;
  }

  get requesterId(): string {
    return this.props.requesterId;
  }

  get status(): ConnectionRecordState {
    return this.props.status;
  }

  get source(): ConnectionSource {
    return this.props.source;
  }

  get declinedBy(): string | null {
    return this.props.declinedBy;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }

  get updatedAt(): string {
    return this.props.updatedAt;
  }

  get acceptedAt(): string | null {
    return this.props.acceptedAt;
  }
}
