import {
  VOICE_WS_EVENTS,
  type RtcIceCandidateDto,
  type RtcSessionDescriptionDto,
  type VoiceSignalReason,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { VoiceRoomStatePort } from '../../domain/ports/voice-room-state.port';

export class RelayWebRtcSignalUseCase {
  constructor(
    private readonly roomState: VoiceRoomStatePort,
    private readonly realtime: RealtimeEmitterPort,
  ) {}

  async relayOffer(cmd: {
    channelId: string;
    fromUserId: string;
    targetUserId: string;
    sdp: RtcSessionDescriptionDto;
    reason: VoiceSignalReason;
  }): Promise<void> {
    const targetSocketId = this.assertAndResolveTargetSocket(
      cmd.channelId,
      cmd.fromUserId,
      cmd.targetUserId,
    );

    this.realtime.emitToSocket(targetSocketId, VOICE_WS_EVENTS.SIGNAL_OFFER, {
      channelId: cmd.channelId,
      fromUserId: cmd.fromUserId,
      sdp: cmd.sdp,
      reason: cmd.reason,
    });
  }

  async relayAnswer(cmd: {
    channelId: string;
    fromUserId: string;
    targetUserId: string;
    sdp: RtcSessionDescriptionDto;
  }): Promise<void> {
    const targetSocketId = this.assertAndResolveTargetSocket(
      cmd.channelId,
      cmd.fromUserId,
      cmd.targetUserId,
    );

    this.realtime.emitToSocket(targetSocketId, VOICE_WS_EVENTS.SIGNAL_ANSWER, {
      channelId: cmd.channelId,
      fromUserId: cmd.fromUserId,
      sdp: cmd.sdp,
    });
  }

  async relayIceCandidate(cmd: {
    channelId: string;
    fromUserId: string;
    targetUserId: string;
    candidate: RtcIceCandidateDto;
  }): Promise<void> {
    const targetSocketId = this.assertAndResolveTargetSocket(
      cmd.channelId,
      cmd.fromUserId,
      cmd.targetUserId,
    );

    this.realtime.emitToSocket(targetSocketId, VOICE_WS_EVENTS.SIGNAL_ICE_CANDIDATE, {
      channelId: cmd.channelId,
      fromUserId: cmd.fromUserId,
      candidate: cmd.candidate,
    });
  }

  private assertAndResolveTargetSocket(
    channelId: string,
    fromUserId: string,
    targetUserId: string,
  ): string {
    if (!this.roomState.isUserInRoom(channelId, fromUserId)) {
      throw new DomainError(
        'VOICE_NOT_IN_ROOM',
        'Voce precisa estar na sala de voz para sinalizar conexoes WebRTC.',
      );
    }

    if (fromUserId === targetUserId) {
      throw new DomainError(
        'VOICE_PEER_NOT_IN_ROOM',
        'Nao e possivel enviar sinal WebRTC para si mesmo.',
      );
    }

    const targetSocketId = this.roomState.getParticipantSocketInRoom(
      channelId,
      targetUserId,
    );
    if (!targetSocketId) {
      throw new DomainError(
        'VOICE_PEER_NOT_IN_ROOM',
        'O participante de destino nao esta conectado nesta sala de voz.',
      );
    }

    return targetSocketId;
  }
}
