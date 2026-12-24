import {
  assertValidMessageContentAndAttachment,
  type MessageAttachment,
} from './message-attachment';

export const MESSAGE_MAX_LENGTH = 2000;

export interface ChannelMessageProps {
  id: string;
  channelId: string;
  authorId: string;
  content: string;
  attachment: MessageAttachment | null;
  createdAt: string;
}

export interface CreateChannelMessageInput {
  id: string;
  channelId: string;
  authorId: string;
  content?: string;
  attachment?: MessageAttachment | null;
  nowIso: string;
}

export class ChannelMessage {
  private readonly props: ChannelMessageProps;

  private constructor(props: ChannelMessageProps) {
    this.props = props;
  }

  static create(input: CreateChannelMessageInput): ChannelMessage {
    const content = (input.content ?? '').trim();
    const attachment = input.attachment ?? null;

    assertValidMessageContentAndAttachment(
      content,
      attachment,
      MESSAGE_MAX_LENGTH,
    );

    return new ChannelMessage({
      id: input.id,
      channelId: input.channelId,
      authorId: input.authorId,
      content,
      attachment,
      createdAt: input.nowIso,
    });
  }

  static rehydrate(props: ChannelMessageProps): ChannelMessage {
    return new ChannelMessage(props);
  }

  get id(): string {
    return this.props.id;
  }

  get channelId(): string {
    return this.props.channelId;
  }

  get authorId(): string {
    return this.props.authorId;
  }

  get content(): string {
    return this.props.content;
  }

  get attachment(): MessageAttachment | null {
    return this.props.attachment;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }
}
