import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelType } from '../../../../shared/domain/ports/channel-access.port';
import type { GroupRole } from '../../../../shared/domain/ports/group-membership-checker.port';

export interface GroupProps {
  id: string;
  name: string;
  description: string | null;
  inviteCode: string;
  ownerId: string;
  avatarMediaKey?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateGroupInput {
  id: string;
  name: string;
  description?: string | null;
  inviteCode: string;
  ownerId: string;
  avatarMediaKey?: string | null;
  nowIso: string;
}

export interface GroupMember {
  groupId: string;
  userId: string;
  role: GroupRole;
  joinedAt: string;
  restrictedUntil?: string | null;
}

export interface GroupChannelSummary {
  id: string;
  groupId: string;
  name: string;
  type: ChannelType;
  maxParticipants: number | null;
  createdAt: string;
}

export class Group {
  private readonly props: GroupProps;

  private constructor(props: GroupProps) {
    this.props = props;
  }

  static normalizeInviteCode(raw: string): string {
    return raw.trim().toUpperCase();
  }

  static create(input: CreateGroupInput): Group {
    const name = input.name.trim();
    if (name.length < 3 || name.length > 60) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'O nome do grupo deve ter entre 3 e 60 caracteres.',
      );
    }

    let description: string | null = null;
    if (input.description !== undefined && input.description !== null) {
      const trimmed = input.description.trim();
      if (trimmed.length > 200) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'A descricao do grupo deve ter no maximo 200 caracteres.',
        );
      }
      description = trimmed.length > 0 ? trimmed : null;
    }

    const inviteCode = Group.normalizeInviteCode(input.inviteCode);
    if (inviteCode.length < 4 || inviteCode.length > 32) {
      throw new DomainError('VALIDATION_ERROR', 'Codigo de convite invalido.');
    }

    return new Group({
      id: input.id,
      name,
      description,
      inviteCode,
      ownerId: input.ownerId,
      avatarMediaKey: input.avatarMediaKey ?? null,
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
    });
  }

  static rehydrate(props: GroupProps): Group {
    return new Group(props);
  }

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get description(): string | null {
    return this.props.description;
  }

  get inviteCode(): string {
    return this.props.inviteCode;
  }

  get ownerId(): string {
    return this.props.ownerId;
  }

  get avatarMediaKey(): string | null {
    return this.props.avatarMediaKey ?? null;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }

  get updatedAt(): string {
    return this.props.updatedAt;
  }
}
