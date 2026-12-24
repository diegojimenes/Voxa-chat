import {
  MUSIC_WS_EVENTS,
  type MusicActionAckData,
  type MusicQueueAddAckData,
  type MusicQueueRemoveAckData,
  type MusicRoomStateDto,
  type MusicSearchResultDto,
} from '@voxa/contracts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import { socketClient } from '../../../shared/infrastructure/realtime/socket-client';
import {
  EMPTY_MUSIC_STATE,
  type MusicActionState,
  type MusicContextValue,
  type MusicSearchState,
  type MusicViewStatus,
} from '../domain/music.types';
import { looksLikeYouTubeLinkInput, parseYouTubeLinkInput } from '../domain/music-url';
import { durationMsOf } from '../domain/music-sync';
import { readMusicMuted, readMusicVolume, writeMusicMuted, writeMusicVolume } from '../domain/music-storage';
import { musicApi } from '../infrastructure/music.api';
import { useMusicAudio } from './use-music-audio';

const MusicContext = createContext<MusicContextValue | null>(null);

function errorMessageFromCode(code: string, fallback: string): string {
  switch (code) {
    case 'MUSIC_INVALID_URL':
      return 'Esse link do YouTube não é válido.';
    case 'MUSIC_INVALID_SEEK':
      return 'Não foi possível avançar para esse ponto da música.';
    case 'MUSIC_LIVESTREAM_UNSUPPORTED':
      return 'Transmissões ao vivo não são suportadas no momento.';
    case 'MUSIC_TRACK_TOO_LONG':
      return 'Este vídeo é muito longo para tocar na sala.';
    case 'MUSIC_AUDIO_TOO_LARGE':
      return 'Este áudio é grande demais para tocar na sala.';
    case 'MUSIC_TRACK_NOT_AVAILABLE':
      return 'Este vídeo não está disponível.';
    case 'MUSIC_ALREADY_IN_QUEUE':
      return 'Esta música já está na fila.';
    case 'MUSIC_QUEUE_FULL':
      return 'A fila está cheia (máximo de 30 músicas).';
    case 'MUSIC_NOT_PLAYING':
      return 'Não há música tocando no momento.';
    case 'MUSIC_AUDIO_NOT_READY':
      return 'O áudio ainda não está pronto. Tente novamente em instantes.';
    case 'MUSIC_TRACK_NOT_FOUND':
      return 'Esta música não foi encontrada.';
    case 'MUSIC_TRACK_NOT_IN_QUEUE':
      return 'Esta música não está mais na fila.';
    case 'MUSIC_STREAM_TOKEN_INVALID':
      return 'A sessão de áudio expirou. Atualizando...';
    case 'MUSIC_RANGE_NOT_SATISFIABLE':
      return 'Não foi possível carregar este trecho do áudio.';
    case 'MUSIC_PROVIDER_UNAVAILABLE':
      return 'O serviço de música está indisponível no momento. Tente novamente em instantes.';
    case 'FORBIDDEN':
      return 'Você não tem permissão para controlar a música nesta sala.';
    case 'VALIDATION_ERROR':
      return 'Não foi possível concluir essa ação. Verifique os dados e tente novamente.';
    default:
      return fallback;
  }
}

function mapAckError(err: { code: string; message: string }): string {
  return errorMessageFromCode(err.code, err.message || 'Não foi possível concluir esta ação. Tente novamente.');
}

function deriveViewStatus(state: MusicRoomStateDto | null): MusicViewStatus {
  if (!state || state.status === 'idle') return 'idle';
  if (state.status === 'loading') return 'loading';
  if (state.status === 'playing') return 'playing';
  if (state.status === 'paused') {
    return state.lastError ? 'error' : 'paused';
  }
  return 'idle';
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const voice = useVoiceBridge();
  const activeChannelId = voice.activeChannelId;
  const deafened = voice.deafened;

  const [state, setState] = useState<MusicRoomStateDto | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [searchState, setSearchState] = useState<MusicSearchState>(EMPTY_MUSIC_STATE);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionState, setActionState] = useState<MusicActionState>({
    kind: null,
    pending: false,
    trackId: null,
    message: null,
  });
  const [volume, setVolumeState] = useState<number>(() => (typeof window === 'undefined' ? 0.8 : readMusicVolume()));
  const [mutedLocal, setMutedLocal] = useState<boolean>(() => (typeof window === 'undefined' ? false : readMusicMuted()));

  const generationRef = useRef(0);
  const lastRevisionRef = useRef(-1);
  const searchAbortRef = useRef<AbortController | null>(null);
  const activeChannelIdRef = useRef<string | null>(activeChannelId);

  useEffect(() => {
    activeChannelIdRef.current = activeChannelId;
  }, [activeChannelId]);

  const applyState = useCallback((next: MusicRoomStateDto | null, allowSameRevision = false) => {
    if (!next) {
      lastRevisionRef.current = -1;
      setState(null);
      return;
    }
    const last = lastRevisionRef.current;
    if (next.revision < last) return;
    if (next.revision === last && !allowSameRevision) return;
    lastRevisionRef.current = next.revision;
    setState(next);
  }, []);

  const refreshState = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    const gen = generationRef.current;
    try {
      const next = await musicApi.getState(channelId);
      if (generationRef.current !== gen || activeChannelIdRef.current !== channelId) return;
      applyState(next, true);
    } catch {
      // ignore refresh failures; socket or next action can recover
    }
  }, [applyState]);

  const { positionMs, autoplayBlocked, unlockAudio } = useMusicAudio({
    state,
    channelId: activeChannelId,
    deafened,
    volume,
    mutedLocal,
    refreshState,
  });

  // Subscribe to state updates and load initial state when active channel changes.
  useEffect(() => {
    generationRef.current += 1;
    const gen = generationRef.current;
    lastRevisionRef.current = -1;
    setState(null);
    setActionError(null);
    setActionState({ kind: null, pending: false, trackId: null, message: null });
    setSearchState((prev) => ({ ...EMPTY_MUSIC_STATE, query: prev.query }));

    if (!activeChannelId) {
      setPanelOpen(false);
      return;
    }

    const onStateUpdated = (payload: MusicRoomStateDto) => {
      if (generationRef.current !== gen) return;
      if (payload.channelId !== activeChannelIdRef.current) return;
      const last = lastRevisionRef.current;
      if (payload.revision > last + 1 && last >= 0) {
        void refreshState();
        return;
      }
      applyState(payload, false);
    };

    const unsubscribe = socketClient.on<MusicRoomStateDto>(MUSIC_WS_EVENTS.STATE_UPDATED, onStateUpdated);

    void (async () => {
      try {
        const snapshot = await musicApi.getState(activeChannelId);
        if (generationRef.current !== gen || activeChannelIdRef.current !== activeChannelId) return;
        applyState(snapshot, true);
      } catch {
        // fallback to WS state:get
        const ack = await socketClient.emitWithAck<MusicActionAckData>(MUSIC_WS_EVENTS.STATE_GET, { channelId: activeChannelId });
        if (generationRef.current !== gen || activeChannelIdRef.current !== activeChannelId) return;
        if (ack.ok) {
          applyState(ack.data.state, true);
        }
      }
    })();

    return () => {
      unsubscribe();
      searchAbortRef.current?.abort();
    };
  }, [activeChannelId, applyState, refreshState]);

  const runAckAction = useCallback(
    async <TData extends MusicActionAckData | MusicQueueAddAckData | MusicQueueRemoveAckData>(
      event: string,
      payload: unknown,
      kind: MusicActionState['kind'],
      trackId: string | null = null,
      timeoutMs = 10000,
    ): Promise<{ ok: true; data: TData } | { ok: false; message: string }> => {
      setActionError(null);
      setActionState({ kind, pending: true, trackId, message: null });
      try {
        const ack = await socketClient.emitWithAck<TData>(event, payload, timeoutMs);
        if (!ack.ok) {
          const message = mapAckError(ack.error);
          setActionError(message);
          return { ok: false, message };
        }
        applyState(ack.data.state, true);
        return { ok: true, data: ack.data };
      } finally {
        setActionState((prev) => (prev.kind === kind && prev.trackId === trackId ? { kind: null, pending: false, trackId: null, message: null } : prev));
      }
    },
    [applyState],
  );

  const search = useCallback(async (query: string) => {
    const channelId = activeChannelIdRef.current;
    const trimmed = query.trim();
    setSearchState((prev) => ({ ...prev, query, error: null }));
    if (!channelId) {
      setSearchState((prev) => ({ ...prev, loading: false, error: 'Entre em uma sala de voz para buscar músicas.', results: [] }));
      return;
    }
    if (trimmed.length < 2) {
      setSearchState((prev) => ({ ...prev, loading: false, error: 'Digite pelo menos 2 caracteres para buscar.', results: [], submittedQuery: null }));
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchState((prev) => ({ ...prev, loading: true, error: null, submittedQuery: trimmed }));

    try {
      const response = await musicApi.search(channelId, trimmed, controller.signal);
      if (controller.signal.aborted || activeChannelIdRef.current !== channelId) return;
      setSearchState((prev) => ({ ...prev, loading: false, results: response.results, error: null, submittedQuery: response.query }));
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'Não foi possível buscar músicas agora.';
      setSearchState((prev) => ({ ...prev, loading: false, error: message, results: [] }));
    }
  }, []);

  const addTrack = useCallback(async (track: { trackId?: string; url?: string; result?: MusicSearchResultDto }) => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) {
      setActionError('Entre em uma sala de voz para adicionar músicas.');
      return;
    }
    const payload = track.trackId
      ? { channelId, trackId: track.trackId }
      : track.url
        ? { channelId, url: track.url }
        : null;
    if (!payload) return;

    const res = await runAckAction<MusicQueueAddAckData>(
      MUSIC_WS_EVENTS.QUEUE_ADD,
      payload,
      'add',
      track.trackId ?? track.result?.id ?? null,
      20000,
    );
    if (res.ok) {
      setSearchState((prev) => ({ ...prev, error: null }));
    }
  }, [runAckAction]);

  const submitInput = useCallback(async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const parsed = parseYouTubeLinkInput(trimmed);
    if (parsed.ok && parsed.canonicalUrl) {
      await addTrack({ url: parsed.canonicalUrl });
      return;
    }
    if (looksLikeYouTubeLinkInput(trimmed)) {
      setSearchState((prev) => ({ ...prev, error: 'Esse link do YouTube não é válido.', loading: false }));
      return;
    }
    await search(trimmed);
  }, [addTrack, search]);

  const pause = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    await runAckAction<MusicActionAckData>(MUSIC_WS_EVENTS.PLAYBACK_PAUSE, { channelId }, 'pause');
  }, [runAckAction]);

  const resume = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    await runAckAction<MusicActionAckData>(MUSIC_WS_EVENTS.PLAYBACK_RESUME, { channelId }, 'resume', null, 20000);
  }, [runAckAction]);

  const togglePlay = useCallback(async () => {
    if (!state) return;
    if (state.status === 'playing') {
      await pause();
      return;
    }
    if (state.status === 'paused') {
      await resume();
    }
  }, [pause, resume, state]);

  const skip = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    await runAckAction<MusicActionAckData>(MUSIC_WS_EVENTS.PLAYBACK_SKIP, { channelId }, 'skip', null, 20000);
  }, [runAckAction]);

  const seek = useCallback(async (positionMs: number) => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    const next = Math.max(0, Math.floor(positionMs));
    await runAckAction<MusicActionAckData>(MUSIC_WS_EVENTS.PLAYBACK_SEEK, { channelId, positionMs: next }, 'seek');
  }, [runAckAction]);

  const stop = useCallback(async () => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    await runAckAction<MusicActionAckData>(MUSIC_WS_EVENTS.PLAYBACK_STOP, { channelId }, 'stop');
  }, [runAckAction]);

  const removeFromQueue = useCallback(async (trackId: string) => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    const previous = state;
    // optimistic remove
    if (previous) {
      const next: MusicRoomStateDto = { ...previous, queue: previous.queue.filter((t) => t.id !== trackId), revision: previous.revision + 1 };
      setState(next);
    }
    const ack = await socketClient.emitWithAck<MusicQueueRemoveAckData>(
      MUSIC_WS_EVENTS.QUEUE_REMOVE,
      { channelId, trackId },
      10000,
    );
    if (!ack.ok) {
      if (previous) setState(previous);
      setActionError(mapAckError(ack.error));
      return;
    }
    applyState(ack.data.state, true);
  }, [applyState, state]);

  const setVolume = useCallback((next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setVolumeState(clamped);
    writeMusicVolume(clamped);
  }, []);

  const toggleMute = useCallback(() => {
    setMutedLocal((prev) => {
      const next = !prev;
      writeMusicMuted(next);
      return next;
    });
  }, []);

  const openPanel = useCallback(() => {
    setPanelOpen(true);
    voice.setStageExpanded?.(true);
  }, [voice]);

  const closePanel = useCallback(() => setPanelOpen(false), []);
  const togglePanel = useCallback(() => {
    setPanelOpen((prev) => {
      const next = !prev;
      if (next) voice.setStageExpanded?.(true);
      return next;
    });
  }, [voice]);

  const viewStatus = useMemo(() => deriveViewStatus(state), [state]);
  const durationMs = useMemo(() => durationMsOf(state), [state]);

  const value = useMemo<MusicContextValue>(() => ({
    state,
    viewStatus,
    positionMs,
    durationMs,
    volume,
    mutedLocal,
    deafened,
    autoplayBlocked,
    panelOpen,
    searchState,
    actionError,
    search,
    submitInput,
    addTrack,
    pause,
    resume,
    togglePlay,
    skip,
    seek,
    stop,
    removeFromQueue,
    setVolume,
    toggleMute,
    unlockAudio,
    openPanel,
    closePanel,
    togglePanel,
    refreshState,
  }), [
    state, viewStatus, positionMs, durationMs, volume, mutedLocal, deafened, autoplayBlocked, panelOpen,
    searchState, actionError, search, submitInput, addTrack, pause, resume, togglePlay, skip, seek, stop,
    removeFromQueue, setVolume, toggleMute, unlockAudio, openPanel, closePanel, togglePanel, refreshState,
  ]);

  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
}

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) {
    throw new Error('useMusic deve ser usado dentro de MusicProvider.');
  }
  return ctx;
}

export function useMusicOptional(): MusicContextValue | null {
  return useContext(MusicContext);
}
