import { createContext, useContext } from 'react';
import type { VoiceParticipantDto, VoiceRoomStateDto } from '@voxa/contracts';

export interface VoiceChannelOccupancy {
  channelId: string;
  participants: VoiceParticipantDto[];
  activeScreenShareUserId: string | null;
}

export interface VoiceBridgeValue {
  enabled: boolean;
  activeChannelId: string | null;
  activeChannelName: string | null;
  roomState: VoiceRoomStateDto | null;
  occupancyByChannel: Record<string, VoiceChannelOccupancy>;
  joiningChannelId: string | null;
  muted: boolean;
  deafened: boolean;
  screenSharing: boolean;
  stageExpanded?: boolean;
  error: string | null;
  joinChannel: (channelId: string, channelName?: string) => Promise<void>;
  leaveChannel: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => Promise<void>;
  toggleStageExpanded?: () => void;
  setStageExpanded?: (open: boolean) => void;
  clearError: () => void;
}

const defaultVoiceBridge: VoiceBridgeValue = {
  enabled: false,
  activeChannelId: null,
  activeChannelName: null,
  roomState: null,
  occupancyByChannel: {},
  joiningChannelId: null,
  muted: false,
  deafened: false,
  screenSharing: false,
  stageExpanded: false,
  error: null,
  joinChannel: async () => {},
  leaveChannel: async () => {},
  toggleMute: () => {},
  toggleDeafen: () => {},
  startScreenShare: async () => {},
  stopScreenShare: async () => {},
  toggleStageExpanded: () => {},
  setStageExpanded: () => {},
  clearError: () => {},
};

export const VoiceBridgeContext = createContext<VoiceBridgeValue>(defaultVoiceBridge);

export function useVoiceBridge(): VoiceBridgeValue {
  return useContext(VoiceBridgeContext);
}
