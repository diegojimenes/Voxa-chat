import { MESSAGE_MAX_LENGTH } from './channel-message.entity';
import {
  assertValidMessageContentAndAttachment,
  type MessageAttachment,
} from './message-attachment';

export interface DirectMessageProps {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  attachment: MessageAttachment | null;
  createdAt: string;
}

export interface CreateDirectMessageInput {
  id: string;
  conversationId: string;
  senderId: string;
  content?: string;
  attachment?: MessageAttachment | null;
  nowIso: string;
}

export class DirectMessage {
  private readonly props: DirectMessageProps;

  private constructor(props: DirectMessageProps) {
    this.props = props;
  }

  static create(input: CreateDirectMessageInput): DirectMessage {
    const content = (input.content ?? '').trim();
    const attachment = input.attachment ?? null;

    assertValidMessageContentAndAttachment(
      content,
      attachment,
      MESSAGE_MAX_LENGTH,
    );

    return new DirectMessage({
      id: input.id,
      conversationId: input.conversationId,
      senderId: input.senderId,
      content,
      attachment,
      createdAt: input.nowIso,
    });
  }

  static rehydrate(props: DirectMessageProps): DirectMessage {
    return new DirectMessage(props);
  }

  get id(): string {
    return this.props.id;
  }

  get conversationId(): string {
    return this.props.conversationId;
  }

  get senderId(): string {
    return this.props.senderId;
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
