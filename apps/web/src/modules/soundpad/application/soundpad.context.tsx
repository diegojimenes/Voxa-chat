import {
  SOUNDPAD_COOLDOWN_DEFAULT_MS,
  SOUNDPAD_MAX_SOUNDS_PER_USER,
  SOUNDPAD_WS_EVENTS,
  type SoundpadPlayAckData,
  type SoundpadPlayedEvent,
  type SoundpadSoundDto,
} from '@voxa/contracts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import { socketClient, type SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { useAuth } from '../../auth/application/auth.context';
import {
  clampSoundpadVolume,
  readSoundpadMuted,
  readSoundpadVolume,
  writeSoundpadMuted,
  writeSoundpadVolume,
} from '../domain/soundpad-storage';
import type {
  SoundpadContextValue,
  SoundpadPlaybackActivity,
  UploadSoundpadSoundInput,
} from '../domain/soundpad.types';
import { soundpadApi, type SoundpadApi } from '../infrastructure/soundpad.api';
import { useSoundpadAudio } from './use-soundpad-audio';

export interface SoundpadContextWithTrigger extends SoundpadContextValue {
  triggerRef: MutableRefObject<HTMLButtonElement | null>;
}

const SoundpadContext = createContext<SoundpadContextWithTrigger | null>(null);

function mapSoundpadErrorMessage(code: string, fallback: string): string {
  switch (code) {
    case 'SOUNDPAD_SOUND_NOT_FOUND':
      return 'Este som não foi encontrado.';
    case 'SOUNDPAD_AUDIO_TOO_LARGE':
      return 'O áudio deve ter no máximo 2 MB.';
    case 'SOUNDPAD_AUDIO_TOO_LONG':
      return 'O áudio precisa ter no máximo 10 segundos.';
    case 'SOUNDPAD_UNSUPPORTED_TYPE':
      return 'Formato inválido. Use MP3, OGG, WAV ou WebM.';
    case 'SOUNDPAD_INVALID_AUDIO':
      return 'Não foi possível ler este arquivo de áudio.';
    case 'SOUNDPAD_COOLDOWN_ACTIVE':
      return 'Aguarde um instante antes de tocar outro som.';
    case 'SOUNDPAD_LIMIT_REACHED':
      return 'Você atingiu o limite de sons pessoais.';
    case 'FORBIDDEN':
      return 'Você não tem permissão para fazer isso nesta sala.';
    default:
      return fallback;
  }
}

export interface SoundpadProviderProps {
  children: ReactNode;
  api?: SoundpadApi;
  socket?: SocketClient;
}

export function SoundpadProvider({
  children,
  api = soundpadApi,
  socket = socketClient,
}: SoundpadProviderProps) {
  const { accessToken: token, user } = useAuth();
  const { activeChannelId, deafened } = useVoiceBridge();

  const [items, setItems] = useState<SoundpadSoundDto[]>([]);
  const [officialCount, setOfficialCount] = useState(0);
  const [personalCount, setPersonalCount] = useState(0);
  const [maxPersonalSounds, setMaxPersonalSounds] = useState(
    SOUNDPAD_MAX_SOUNDS_PER_USER,
  );
  const [cooldownMs, setCooldownMs] = useState(SOUNDPAD_COOLDOWN_DEFAULT_MS);
  const [loading, setLoading] = useState(false);
  const [loadedForUserId, setLoadedForUserId] = useState<string | null>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [activePlayback, setActivePlayback] =
    useState<SoundpadPlaybackActivity | null>(null);
  const [activityAlert, setActivityAlert] =
    useState<SoundpadPlaybackActivity | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [volume, setVolumeState] = useState<number>(() =>
    typeof window === 'undefined' ? 0.8 : readSoundpadVolume(),
  );
  const [mutedLocal, setMutedLocal] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : readSoundpadMuted(),
  );

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const activeChannelIdRef = useRef<string | null>(activeChannelId);
  activeChannelIdRef.current = activeChannelId;

  const playbackTimerRef = useRef<number | null>(null);
  const alertTimerRef = useRef<number | null>(null);

  const clearPlaybackTimers = useCallback(() => {
    if (playbackTimerRef.current !== null) {
      window.clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    if (alertTimerRef.current !== null) {
      window.clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
  }, []);

  const handlePlaybackEnded = useCallback(() => {
    if (playbackTimerRef.current !== null) {
      window.clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    setActivePlayback(null);
  }, []);

  const {
    autoplayBlocked,
    playEffect,
    stopAll,
    unlockAutoplay,
    dismissAutoplayBlocked,
  } = useSoundpadAudio({
    volume,
    mutedLocal,
    deafened,
    onPlaybackEnded: handlePlaybackEnded,
  });

  // Limpa tudo ao sair da sala de voz ou trocar de sala
  useEffect(() => {
    if (!activeChannelId) {
      clearPlaybackTimers();
      stopAll();
      setPopoverOpen(false);
      setActivePlayback(null);
      setActivityAlert(null);
      setCooldownUntil(null);
      setCooldownRemainingMs(0);
      setError(null);
      return;
    }

    // Troca de canal também interrompe o som da sala anterior
    return () => {
      clearPlaybackTimers();
      stopAll();
      setActivePlayback(null);
      setActivityAlert(null);
      setCooldownUntil(null);
      setCooldownRemainingMs(0);
    };
  }, [activeChannelId, clearPlaybackTimers, stopAll]);

  // Limpa lista ao trocar/deslogar usuário
  useEffect(() => {
    if (!token || !user) {
      setItems([]);
      setOfficialCount(0);
      setPersonalCount(0);
      setLoadedForUserId(null);
      setPopoverOpen(false);
      clearPlaybackTimers();
      stopAll();
    }
  }, [token, user, clearPlaybackTimers, stopAll]);

  const refreshSounds = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.listSounds('all');
      setItems(res.items);
      setOfficialCount(res.officialCount);
      setPersonalCount(res.personalCount);
      setMaxPersonalSounds(res.maxPersonalSounds);
      setCooldownMs(res.cooldownMs);
      setLoadedForUserId(user?.id ?? 'authenticated');
    } catch (err: unknown) {
      const msg =
        err instanceof ApiError
          ? mapSoundpadErrorMessage(err.code, err.message)
          : 'Não foi possível carregar os sons do Soundpad.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [api, token, user?.id]);

  // Carrega sons automaticamente quando usuário entra na sala ou abre o popover pela primeira vez
  useEffect(() => {
    if (!token || !activeChannelId) return;
    const currentUserKey = user?.id ?? 'authenticated';
    if (loadedForUserId === currentUserKey) return;
    void refreshSounds();
  }, [token, activeChannelId, user?.id, loadedForUserId, refreshSounds]);

  // Contagem regressiva do cooldown
  useEffect(() => {
    if (cooldownUntil === null) {
      setCooldownRemainingMs(0);
      return;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, cooldownUntil - Date.now());
      setCooldownRemainingMs(remaining);
      if (remaining <= 0) {
        setCooldownUntil(null);
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 200);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [cooldownUntil]);

  // Assinatura do evento WebSocket soundpad:played
  useEffect(() => {
    const unsubscribe = socket.on<SoundpadPlayedEvent>(
      SOUNDPAD_WS_EVENTS.PLAYED,
      (event) => {
        if (!activeChannelIdRef.current || event.channelId !== activeChannelIdRef.current) {
          return;
        }

        clearPlaybackTimers();

        const activity: SoundpadPlaybackActivity = {
          playbackId: event.playbackId,
          sound: event.sound,
          triggeredBy: event.triggeredBy,
          triggeredAtMs: event.triggeredAtMs,
        };

        setActivePlayback(activity);
        setActivityAlert(activity);

        void playEffect(event.sound.audioUrl);

        const soundDuration = Math.max(600, event.sound.durationMs);
        playbackTimerRef.current = window.setTimeout(() => {
          playbackTimerRef.current = null;
          setActivePlayback((curr) =>
            curr?.playbackId === event.playbackId ? null : curr,
          );
        }, soundDuration + 200);

        const alertDuration = Math.min(Math.max(event.sound.durationMs, 3000), 4000);
        alertTimerRef.current = window.setTimeout(() => {
          alertTimerRef.current = null;
          setActivityAlert((curr) =>
            curr?.playbackId === event.playbackId ? null : curr,
          );
        }, alertDuration);
      },
    );

    return () => {
      unsubscribe();
    };
  }, [socket, clearPlaybackTimers, playEffect]);

  const openPopover = useCallback(() => {
    setError(null);
    setPopoverOpen(true);
    if (token && loadedForUserId !== (user?.id ?? 'authenticated')) {
      void refreshSounds();
    }
  }, [token, loadedForUserId, user?.id, refreshSounds]);

  const closePopover = useCallback(() => {
    setPopoverOpen(false);
  }, []);

  const togglePopover = useCallback(() => {
    setPopoverOpen((prev) => {
      const next = !prev;
      if (next) {
        setError(null);
        if (token && loadedForUserId !== (user?.id ?? 'authenticated')) {
          void refreshSounds();
        }
      }
      return next;
    });
  }, [token, loadedForUserId, user?.id, refreshSounds]);

  const playSound = useCallback(
    async (soundId: string): Promise<boolean> => {
      const channelId = activeChannelIdRef.current;
      if (!channelId) return false;

      if (cooldownUntil !== null && cooldownUntil > Date.now()) {
        return false;
      }

      setError(null);
      const ack = await socket.emitWithAck<SoundpadPlayAckData>(
        SOUNDPAD_WS_EVENTS.PLAY,
        { channelId, soundId },
      );

      if (!ack.ok) {
        const retryAfterRaw = ack.error.details?.retryAfterMs;
        if (
          ack.error.code === 'SOUNDPAD_COOLDOWN_ACTIVE' &&
          typeof retryAfterRaw === 'number' &&
          retryAfterRaw > 0
        ) {
          setCooldownUntil(Date.now() + retryAfterRaw);
          return false;
        }
        setError(mapSoundpadErrorMessage(ack.error.code, ack.error.message));
        return false;
      }

      const nextCooldown = ack.data?.cooldownMs ?? cooldownMs;
      setCooldownUntil(Date.now() + nextCooldown);
      return true;
    },
    [cooldownUntil, cooldownMs, socket],
  );

  const uploadSound = useCallback(
    async (input: UploadSoundpadSoundInput): Promise<SoundpadSoundDto> => {
      setError(null);
      try {
        const res = await api.uploadSound(input);
        setItems((prev) => [res.sound, ...prev]);
        setPersonalCount((prev) => prev + 1);
        return res.sound;
      } catch (err: unknown) {
        const msg =
          err instanceof ApiError
            ? mapSoundpadErrorMessage(err.code, err.message)
            : 'Não foi possível enviar o som. Tente novamente.';
        setError(msg);
        throw new Error(msg);
      }
    },
    [api],
  );

  const deleteSound = useCallback(
    async (soundId: string): Promise<void> => {
      setError(null);
      try {
        await api.deleteSound(soundId);
        setItems((prev) => prev.filter((item) => item.id !== soundId));
        setPersonalCount((prev) => Math.max(0, prev - 1));
      } catch (err: unknown) {
        const msg =
          err instanceof ApiError
            ? mapSoundpadErrorMessage(err.code, err.message)
            : 'Não foi possível excluir o som.';
        setError(msg);
        throw new Error(msg);
      }
    },
    [api],
  );

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = clampSoundpadVolume(nextVolume);
    setVolumeState(clamped);
    writeSoundpadVolume(clamped);
    if (clamped > 0 && mutedLocal) {
      setMutedLocal(false);
      writeSoundpadMuted(false);
    }
  }, [mutedLocal]);

  const toggleMutedLocal = useCallback(() => {
    setMutedLocal((prev) => {
      const next = !prev;
      writeSoundpadMuted(next);
      return next;
    });
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<SoundpadContextWithTrigger>(
    () => ({
      items,
      officialCount,
      personalCount,
      maxPersonalSounds,
      cooldownMs,
      loading,
      popoverOpen,
      activePlayback,
      activityAlert,
      cooldownRemainingMs,
      volume,
      mutedLocal,
      deafened,
      autoplayBlocked,
      error,
      triggerRef,
      openPopover,
      closePopover,
      togglePopover,
      refreshSounds,
      playSound,
      uploadSound,
      deleteSound,
      setVolume,
      toggleMutedLocal,
      unlockAutoplay,
      dismissAutoplayBlocked,
      clearError,
    }),
    [
      items,
      officialCount,
      personalCount,
      maxPersonalSounds,
      cooldownMs,
      loading,
      popoverOpen,
      activePlayback,
      activityAlert,
      cooldownRemainingMs,
      volume,
      mutedLocal,
      deafened,
      autoplayBlocked,
      error,
      openPopover,
      closePopover,
      togglePopover,
      refreshSounds,
      playSound,
      uploadSound,
      deleteSound,
      setVolume,
      toggleMutedLocal,
      unlockAutoplay,
      dismissAutoplayBlocked,
      clearError,
    ],
  );

  return (
    <SoundpadContext.Provider value={value}>
      {children}
    </SoundpadContext.Provider>
  );
}

export function useSoundpadOptional(): SoundpadContextWithTrigger | null {
  return useContext(SoundpadContext);
}

export function useSoundpad(): SoundpadContextWithTrigger {
  const ctx = useContext(SoundpadContext);
  if (!ctx) {
    throw new Error('useSoundpad deve ser usado dentro de SoundpadProvider.');
  }
  return ctx;
}
