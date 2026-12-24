export const MUSIC_PLAYBACK_RUNTIME_PORT = Symbol('MUSIC_PLAYBACK_RUNTIME_PORT');

export interface MusicLoadHandle {
  loadId: string;
  signal: AbortSignal;
  cancel(): void;
}

export interface MusicTrackEndScheduleInput {
  channelId: string;
  trackId: string;
  startedAtServerMs: number;
  atServerMs: number;
  onDue: () => void | Promise<void>;
}

export interface MusicPlaybackRuntimePort {
  beginLoad(channelId: string): MusicLoadHandle;
  endLoad(channelId: string, loadId: string): void;
  isCurrentLoad(channelId: string, loadId: string): boolean;
  cancelCurrentLoad(channelId: string): void;
  scheduleTrackEnd(input: MusicTrackEndScheduleInput): void;
  cancelTrackEnd(channelId: string): void;
  disposeRoom(channelId: string): void;
}
