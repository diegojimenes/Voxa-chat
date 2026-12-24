import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelType } from '../../../../shared/domain/ports/channel-access.port';

export const VOICE_CHANNEL_MAX_PARTICIPANTS = 10;

export interface ChannelProps {
  id: string;
  groupId: string;
  name: string;
  type: ChannelType;
  maxParticipants: number | null;
  createdAt: string;
}

export interface CreateChannelInput {
  id: string;
  groupId: string;
  name: string;
  type: ChannelType;
  nowIso: string;
}

export class Channel {
  private readonly props: ChannelProps;

  private constructor(props: ChannelProps) {
    this.props = props;
  }

  static create(input: CreateChannelInput): Channel {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 40) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'O nome do canal deve ter entre 2 e 40 caracteres.',
      );
    }

    if (input.type !== 'TEXT' && input.type !== 'VOICE') {
      throw new DomainError(
        'INVALID_CHANNEL_TYPE',
        'Tipo de canal invalido. Use TEXT ou VOICE.',
      );
    }

    return new Channel({
      id: input.id,
      groupId: input.groupId,
      name,
      type: input.type,
      maxParticipants: input.type === 'VOICE' ? VOICE_CHANNEL_MAX_PARTICIPANTS : null,
      createdAt: input.nowIso,
    });
  }

  static rehydrate(props: ChannelProps): Channel {
    return new Channel(props);
  }

  get id(): string {
    return this.props.id;
  }

  get groupId(): string {
    return this.props.groupId;
  }

  get name(): string {
    return this.props.name;
  }

  get type(): ChannelType {
    return this.props.type;
  }

  get maxParticipants(): number | null {
    return this.props.maxParticipants;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }
}
