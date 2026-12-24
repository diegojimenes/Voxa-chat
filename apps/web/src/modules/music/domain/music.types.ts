import type {
  MusicActionAckData,
  MusicQueueAddAckData,
  MusicQueueRemoveAckData,
  MusicRoomStateDto,
  MusicSearchResponse,
  MusicSearchResultDto,
  MusicTrackDto,
} from '@voxa/contracts';

export type {
  MusicActionAckData,
  MusicQueueAddAckData,
  MusicQueueRemoveAckData,
  MusicRoomStateDto,
  MusicSearchResponse,
  MusicSearchResultDto,
  MusicTrackDto,
};

export type MusicViewStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export interface MusicSearchState {
  query: string;
  loading: boolean;
  results: MusicSearchResultDto[];
  error: string | null;
  submittedQuery: string | null;
}

export interface MusicActionState {
  kind:
    | 'add'
    | 'pause'
    | 'resume'
    | 'skip'
    | 'seek'
    | 'stop'
    | 'remove'
    | 'search'
    | 'state'
    | null;
  pending: boolean;
  trackId: string | null;
  message: string | null;
}

export interface MusicContextValue {
  state: MusicRoomStateDto | null;
  viewStatus: MusicViewStatus;
  positionMs: number;
  durationMs: number;
  volume: number;
  mutedLocal: boolean;
  deafened: boolean;
  autoplayBlocked: boolean;
  panelOpen: boolean;
  searchState: MusicSearchState;
  actionError: string | null;
  search: (query: string) => Promise<void>;
  submitInput: (value: string) => Promise<void>;
  addTrack: (track: { trackId?: string; url?: string; result?: MusicSearchResultDto }) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  togglePlay: () => Promise<void>;
  skip: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  stop: () => Promise<void>;
  removeFromQueue: (trackId: string) => Promise<void>;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  unlockAudio: () => Promise<void>;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  refreshState: () => Promise<void>;
}

export const EMPTY_MUSIC_STATE: MusicSearchState = {
  query: '',
  loading: false,
  results: [],
  error: null,
  submittedQuery: null,
};
