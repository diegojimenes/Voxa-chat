import { DomainError } from '../../../../shared/domain/errors/domain.error';
import { CHANNEL_ACCESS_PORT, type ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import { CHANNEL_MESSAGE_REPOSITORY, type ChannelMessageRepository } from '../../domain/repositories/channel-message.repository';

export class DeleteChannelMessageUseCase {
  constructor(
    private readonly messages: ChannelMessageRepository,
    private readonly channelAccess: ChannelAccessPort,
  ) {}

  async execute(userId: string, channelId: string, messageId: string): Promise<void> {
    await this.channelAccess.assertChannelAccess(channelId, userId, 'TEXT');
    if (!(await this.messages.deleteById(messageId, userId))) {
      throw new DomainError('FORBIDDEN', 'A mensagem não existe ou não pertence a você.');
    }
  }
}
