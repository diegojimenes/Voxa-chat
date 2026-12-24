import type { VoiceParticipantDto } from '@voxa/contracts';

export const VOICE_OCCUPANCY_READER_PORT = Symbol('VOICE_OCCUPANCY_READER_PORT');

export interface VoiceChannelSnapshot {
  channelId: string;
  participants: VoiceParticipantDto[];
  activeScreenShareUserId: string | null;
}

export interface VoiceOccupancyReaderPort {
  getParticipantCount(channelId: string): number;
  getChannelSnapshot(channelId: string): VoiceChannelSnapshot;
  getCountsByChannelIds(channelIds: string[]): Map<string, number>;
}