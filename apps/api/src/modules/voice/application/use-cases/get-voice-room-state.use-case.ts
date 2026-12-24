import { VOICE_MAX_PARTICIPANTS, type VoiceRoomStateDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import type { GroupMembershipCheckerPort } from '../../../../shared/domain/ports/group-membership-checker.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export class GetVoiceRoomStateUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly defaultMaxParticipants: number = VOICE_MAX_PARTICIPANTS,
    private readonly channelAccess?: ChannelAccessPort,
    private readonly groupMembership?: GroupMembershipCheckerPort,
  ) {}

  async execute(channelId: string, userId: string): Promise<VoiceRoomStateDto> {
    let maxParticipants = this.defaultMaxParticipants;

    if (this.channelAccess) {
      const channel = await this.channelAccess.assertChannelAccess(
        channelId,
        userId,
        'VOICE',
      );
      maxParticipants = Math.min(
        channel.maxParticipants ?? this.defaultMaxParticipants,
        this.defaultMaxParticipants,
      );

      if (this.groupMembership) {
        const isMember = await this.groupMembership.isMember(channel.groupId, userId);
        if (!isMember) {
          throw new DomainError(
            'FORBIDDEN',
            'Voce nao pertence ao grupo desta sala de voz.',
          );
        }
      }
    }

    return this.roomState.getRoomState(channelId, maxParticipants);
  }
}
