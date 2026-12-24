import { MUSIC_WS_EVENTS, type MusicRoomStateDto } from '@voxa/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { socketClient } from '../../../shared/infrastructure/realtime/socket-client';
import {
  expectedPositionMs,
  shouldCorrectDrift,
} from '../domain/music-sync';

interface UseMusicAudioOptions {
  state: MusicRoomStateDto | null;
  channelId: string | null;
  deafened: boolean;
  volume: number;
  mutedLocal: boolean;
  refreshState: () => Promise<void>;
}

interface MusicAudioState {
  positionMs: number;
  autoplayBlocked: boolean;
  unlockAudio: () => Promise<void>;
}

export function useMusicAudio(options: UseMusicAudioOptions): MusicAudioState {
  const { state, channelId, deafened, volume, mutedLocal, refreshState } = options;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const receiptPerfRef = useRef<number>(0);
  const stateRef = useRef<MusicRoomStateDto | null>(null);
  const [positionMs, setPositionMs] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const lastRefreshAtRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const tokenRefreshTimerRef = useRef<number | null>(null);
  const lastSourceKeyRef = useRef<string | null>(null);
  const lastSeekRevisionRef = useRef<number | null>(null);
  const audioErrorRecoveryRef = useRef(false);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  const clearTokenRefresh = useCallback(() => {
    if (tokenRefreshTimerRef.current !== null) {
      window.clearTimeout(tokenRefreshTimerRef.current);
      tokenRefreshTimerRef.current = null;
    }
  }, []);

  const stopAudio = useCallback((resetPosition = true) => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    lastSourceKeyRef.current = null;
    if (resetPosition) setPositionMs(0);
  }, []);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (state) {
      receiptPerfRef.current = performance.now();
      setPositionMs(expectedPositionMs(state, receiptPerfRef.current, performance.now()));
    } else {
      setPositionMs(0);
    }
  }, [state]);

  useEffect(() => {
    const audio = ensureAudio();
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.muted = deafened || mutedLocal;
  }, [deafened, mutedLocal, volume, ensureAudio]);

  // Token refresh before expiration.
  useEffect(() => {
    clearTokenRefresh();
    if (!state || !channelId || !state.streamTokenExpiresAtMs || !state.currentTrack) {
      return;
    }
    const msUntilRefresh = state.streamTokenExpiresAtMs - state.serverNowMs - 60_000;
    const delay = Math.max(5_000, msUntilRefresh);
    tokenRefreshTimerRef.current = window.setTimeout(() => {
      void refreshState();
    }, delay);
    return clearTokenRefresh;
  }, [channelId, state, clearTokenRefresh, refreshState]);

  // Drift correction / playback loop.
  useEffect(() => {
    const tick = () => {
      const current = stateRef.current;
      const audio = audioRef.current;
      if (current) {
        const expected = expectedPositionMs(current, receiptPerfRef.current, performance.now());
        setPositionMs(expected);
        if (
          audio &&
          current.status === 'playing' &&
          audio.readyState >= 1 &&
          !audio.seeking &&
          !audio.paused
        ) {
          const drift = Math.abs(audio.currentTime * 1000 - expected);
          if (shouldCorrectDrift(drift)) {
            audio.currentTime = expected / 1000;
          }
        }
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const tryPlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      await audio.play();
      setAutoplayBlocked(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setAutoplayBlocked(true);
      }
    }
  }, []);

  // Main state sync.
  useEffect(() => {
    const audio = ensureAudio();

    if (!channelId || !state) {
      clearTokenRefresh();
      stopAudio(true);
      setAutoplayBlocked(false);
      return;
    }

    if (state.status === 'idle' || !state.currentTrack) {
      clearTokenRefresh();
      stopAudio(true);
      setAutoplayBlocked(false);
      return;
    }

    if (state.status === 'loading') {
      audio.pause();
      setAutoplayBlocked(false);
      return;
    }

    const sourceKey = state.currentTrack.id;
    const hasCurrentSrc = Boolean(audio.getAttribute('src'));
    const needsNewSource =
      Boolean(state.streamUrl) &&
      (lastSourceKeyRef.current !== sourceKey ||
        !hasCurrentSrc ||
        (audioErrorRecoveryRef.current && audio.getAttribute('src') !== state.streamUrl));

    if (needsNewSource && state.streamUrl) {
      audioErrorRecoveryRef.current = false;
      audio.src = state.streamUrl;
      audio.load();
      lastSourceKeyRef.current = sourceKey;
      lastSeekRevisionRef.current = null;
      const setInitialPosition = () => {
        const s = stateRef.current;
        if (!s) return;
        const expected = expectedPositionMs(s, receiptPerfRef.current, performance.now());
        if (Number.isFinite(expected)) {
          audio.currentTime = Math.max(0, expected / 1000);
        }
      };
      if (audio.readyState >= 1) {
        setInitialPosition();
      } else {
        audio.addEventListener('loadedmetadata', setInitialPosition, { once: true });
      }
    }

    if (state.revision !== lastSeekRevisionRef.current && state.streamUrl) {
      const expected = expectedPositionMs(state, receiptPerfRef.current, performance.now());
      if (audio.readyState >= 1 && !audio.seeking) {
        const drift = Math.abs(audio.currentTime * 1000 - expected);
        if (drift > 1500) {
          audio.currentTime = expected / 1000;
        }
      }
      lastSeekRevisionRef.current = state.revision;
    }

    if (state.status === 'paused') {
      audio.pause();
      const expected = expectedPositionMs(state, receiptPerfRef.current, performance.now());
      if (audio.readyState >= 1 && !audio.seeking) {
        const drift = Math.abs(audio.currentTime * 1000 - expected);
        if (shouldCorrectDrift(drift)) {
          audio.currentTime = expected / 1000;
        }
      }
      return;
    }

    if (state.status === 'playing' && state.streamUrl) {
      void tryPlay();
    }
  }, [channelId, state, ensureAudio, stopAudio, clearTokenRefresh, tryPlay]);

  // Ended recovery: ask server for authoritative state.
  useEffect(() => {
    const audio = ensureAudio();
    const onEnded = () => {
      const current = stateRef.current;
      if (!current || !channelId) return;
      window.setTimeout(() => {
        const latest = stateRef.current;
        if (latest && latest.status === 'playing' && latest.revision === current.revision) {
          void socketClient.emitWithAck(MUSIC_WS_EVENTS.STATE_GET, { channelId }).catch(() => {});
          void refreshState();
        }
      }, 1000);
    };
    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [channelId, ensureAudio, refreshState]);

  // Error recovery (refresh state once per 10s).
  useEffect(() => {
    const audio = ensureAudio();
    const onError = () => {
      audioErrorRecoveryRef.current = true;
      const now = Date.now();
      if (!channelId || now - lastRefreshAtRef.current < 10_000) return;
      lastRefreshAtRef.current = now;
      void refreshState();
    };
    audio.addEventListener('error', onError);
    return () => audio.removeEventListener('error', onError);
  }, [channelId, ensureAudio, refreshState]);

  // Visibility resync.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const current = stateRef.current;
      const audio = audioRef.current;
      if (!current || !audio || !current.currentTrack) return;
      const expected = expectedPositionMs(current, receiptPerfRef.current, performance.now());
      if (audio.readyState >= 1 && !audio.seeking) {
        const drift = Math.abs(audio.currentTime * 1000 - expected);
        if (shouldCorrectDrift(drift)) {
          audio.currentTime = expected / 1000;
        }
      }
      if (current.status === 'playing' && audio.paused) {
        void tryPlay();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [tryPlay]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      clearTokenRefresh();
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      audioRef.current = null;
    };
  }, [clearTokenRefresh]);

  const unlockAudio = useCallback(async () => {
    const current = stateRef.current;
    const audio = ensureAudio();
    if (current) {
      const expected = expectedPositionMs(current, receiptPerfRef.current, performance.now());
      if (audio.readyState >= 1 && !audio.seeking && shouldCorrectDrift(Math.abs(audio.currentTime * 1000 - expected))) {
        audio.currentTime = expected / 1000;
      }
    }
    await tryPlay();
  }, [ensureAudio, tryPlay]);

  return { positionMs, autoplayBlocked, unlockAudio };
}
