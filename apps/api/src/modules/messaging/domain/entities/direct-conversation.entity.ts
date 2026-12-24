import { DomainError } from '../../../../shared/domain/errors/domain.error';

export interface DirectConversationProps {
  id: string;
  userAId: string;
  userBId: string;
  createdAt: string;
  lastMessageAt: string;
}

export interface CreateDirectConversationInput {
  id: string;
  initiatorUserId: string;
  targetUserId: string;
  nowIso: string;
}

export class DirectConversation {
  private readonly props: DirectConversationProps;

  private constructor(props: DirectConversationProps) {
    this.props = props;
  }

  static canonicalPair(userOneId: string, userTwoId: string): [string, string] {
    if (userOneId === userTwoId) {
      throw new DomainError(
        'DM_SELF_NOT_ALLOWED',
        'Nao e possivel iniciar uma conversa direta consigo mesmo.',
      );
    }
    return userOneId < userTwoId
      ? [userOneId, userTwoId]
      : [userTwoId, userOneId];
  }

  static create(input: CreateDirectConversationInput): DirectConversation {
    const [userAId, userBId] = DirectConversation.canonicalPair(
      input.initiatorUserId,
      input.targetUserId,
    );

    return new DirectConversation({
      id: input.id,
      userAId,
      userBId,
      createdAt: input.nowIso,
      lastMessageAt: input.nowIso,
    });
  }

  static rehydrate(props: DirectConversationProps): DirectConversation {
    return new DirectConversation(props);
  }

  hasParticipant(userId: string): boolean {
    return this.props.userAId === userId || this.props.userBId === userId;
  }

  getPeerId(userId: string): string {
    return this.props.userAId === userId ? this.props.userBId : this.props.userAId;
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

  get createdAt(): string {
    return this.props.createdAt;
  }

  get lastMessageAt(): string {
    return this.props.lastMessageAt;
  }
}
