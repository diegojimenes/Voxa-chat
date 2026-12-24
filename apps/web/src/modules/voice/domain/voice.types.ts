export type {
  IceServerDto,
  RtcIceCandidateDto,
  RtcSessionDescriptionDto,
  VoiceChannelOccupancyEvent,
  VoiceJoinAckData,
  VoiceParticipantDto,
  VoicePeerJoinedEvent,
  VoicePeerLeftEvent,
  VoicePeerStateEvent,
  VoiceRoomStateDto,
  VoiceScreenStartedEvent,
  VoiceScreenStoppedEvent,
  VoiceSessionReplacedEvent,
  VoiceSignalAnswerEvent,
  VoiceSignalIceCandidateEvent,
  VoiceSignalOfferEvent,
} from '@voxa/contracts';

export type PeerConnectionStatus = 'connecting' | 'connected' | 'failed' | 'disconnected';

export const SCREEN_SHARE_CONSTRAINTS: DisplayMediaStreamOptions = {
  video: {
    width: { ideal: 1280, max: 1280 },
    height: { ideal: 720, max: 720 },
    frameRate: { ideal: 24, max: 30 },
  },
  audio: false,
};

export function computeAdaptiveScreenBitrate(peerCount: number): number {
  if (peerCount <= 4) {
    return 1_200_000;
  }
  if (peerCount <= 7) {
    return 750_000;
  }
  return 500_000;
}
