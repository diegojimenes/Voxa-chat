import type { SoundpadSoundDto, SoundpadTriggeredByDto } from '@voxa/contracts';

export interface SoundpadPlaybackActivity {
  playbackId: string;
  sound: SoundpadSoundDto;
  triggeredBy: SoundpadTriggeredByDto;
  triggeredAtMs: number;
}

export interface UploadSoundpadSoundInput {
  file: File;
  label: string;
  emoji?: string;
}

export interface SoundpadContextValue {
  items: SoundpadSoundDto[];
  officialCount: number;
  personalCount: number;
  maxPersonalSounds: number;
  cooldownMs: number;
  loading: boolean;
  popoverOpen: boolean;
  activePlayback: SoundpadPlaybackActivity | null;
  activityAlert: SoundpadPlaybackActivity | null;
  cooldownRemainingMs: number;
  volume: number;
  mutedLocal: boolean;
  deafened: boolean;
  autoplayBlocked: boolean;
  error: string | null;
  openPopover: () => void;
  closePopover: () => void;
  togglePopover: () => void;
  refreshSounds: () => Promise<void>;
  playSound: (soundId: string) => Promise<boolean>;
  uploadSound: (input: UploadSoundpadSoundInput) => Promise<SoundpadSoundDto>;
  deleteSound: (soundId: string) => Promise<void>;
  setVolume: (volume: number) => void;
  toggleMutedLocal: () => void;
  unlockAutoplay: () => Promise<void>;
  dismissAutoplayBlocked: () => void;
  clearError: () => void;
}
