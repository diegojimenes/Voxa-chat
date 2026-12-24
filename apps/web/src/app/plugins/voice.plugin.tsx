import type { ComponentType, ReactNode } from 'react';
import { VoiceProvider } from '../../modules/voice/application/voice.context';
import { VoiceStage } from '../../modules/voice/presentation/VoiceStage';
import { VoiceStatusBar } from '../../modules/voice/presentation/VoiceStatusBar';

/**
 * Extension point owned by Dev FullStack Senior in Wave 2B.
 */
export interface VoicePluginRegistry {
  VoiceProvider: ComponentType<{ children: ReactNode }>;
  VoiceStatusBar: ComponentType;
  VoiceStage: ComponentType;
}

export const voicePlugin: VoicePluginRegistry = {
  VoiceProvider,
  VoiceStatusBar,
  VoiceStage,
};
