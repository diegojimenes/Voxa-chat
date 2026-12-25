import { createContext, useContext } from 'react';
import type { VoiceParticipantDto, VoiceRoomStateDto } from '@voxa/contracts';
import type { NoiseSuppressionMode } from '../../modules/voice/domain/noise-suppression';
import type { AudioDeviceOption } from '../../modules/voice/domain/audio-devices';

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
  audioInputDeviceId?: string;
  audioOutputDeviceId?: string;
  audioInputDevices?: AudioDeviceOption[];
  audioOutputDevices?: AudioDeviceOption[];
  setAudioInputDevice?: (deviceId: string) => Promise<void>;
  setAudioOutputDevice?: (deviceId: string) => Promise<void>;
  remoteAudioVolumes?: Record<string, number>;
  setRemoteAudioVolume?: (userId: string, volume: number) => void;
  stageExpanded?: boolean;
  noiseSuppressionMode?: NoiseSuppressionMode;
  switchingNoiseSuppression?: boolean;
  error: string | null;
  joinChannel: (channelId: string, channelName?: string) => Promise<void>;
  leaveChannel: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => Promise<void>;
  toggleStageExpanded?: () => void;
  setStageExpanded?: (open: boolean) => void;
  setNoiseSuppressionMode?: (mode: NoiseSuppressionMode) => Promise<void>;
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
  audioInputDeviceId: '',
  audioOutputDeviceId: '',
  audioInputDevices: [],
  audioOutputDevices: [],
  setAudioInputDevice: async () => {},
  setAudioOutputDevice: async () => {},
  remoteAudioVolumes: {},
  setRemoteAudioVolume: () => {},
  stageExpanded: false,
  noiseSuppressionMode: 'standard',
  switchingNoiseSuppression: false,
  error: null,
  joinChannel: async () => {},
  leaveChannel: async () => {},
  toggleMute: () => {},
  toggleDeafen: () => {},
  startScreenShare: async () => {},
  stopScreenShare: async () => {},
  toggleStageExpanded: () => {},
  setStageExpanded: () => {},
  setNoiseSuppressionMode: async () => {},
  clearError: () => {},
};

export const VoiceBridgeContext = createContext<VoiceBridgeValue>(defaultVoiceBridge);

export function useVoiceBridge(): VoiceBridgeValue {
  return useContext(VoiceBridgeContext);
}
