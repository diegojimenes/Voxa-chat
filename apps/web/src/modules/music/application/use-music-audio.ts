import { MUSIC_WS_EVENTS, type MusicRoomStateDto } from '@voxa/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveServerAssetUrl } from '../../../shared/infrastructure/http/server-url';
import { socketClient } from '../../../shared/infrastructure/realtime/socket-client';
import {
  clamp,
  expectedPositionMs,
  shouldCorrectDrift,
} from '../domain/music-sync';
import {
  createHiddenYouTubeContainer,
  loadYouTubeIframeApi,
  YT_STATE_ENDED,
  YT_STATE_PLAYING,
  type YouTubePlayer,
} from '../infrastructure/youtube-iframe';

const YOUTUBE_DRIFT_THRESHOLD_MS = 2500;
const YOUTUBE_DRIFT_CHECK_INTERVAL_MS = 1000;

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

function isClientSyncMode(state: MusicRoomStateDto | null): boolean {
  return Boolean(state && !state.streamUrl && state.currentTrack?.id);
}

export function useMusicAudio(options: UseMusicAudioOptions): MusicAudioState {
  const { state, channelId, deafened, volume, mutedLocal, refreshState } = options;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const receiptPerfRef = useRef<number>(0);
  const stateRef = useRef<MusicRoomStateDto | null>(state);
  const channelIdRef = useRef<string | null>(channelId);
  // Keep refs synchronously up to date during render so async callbacks (iframe_api / onReady)
  // immediately observe channel exit (e.g. VoiceSessionReplaced) without waiting for effects.
  stateRef.current = state;
  channelIdRef.current = channelId;
  const volumeRef = useRef(volume);
  const mutedRef = useRef(deafened || mutedLocal);
  const [positionMs, setPositionMs] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const lastRefreshAtRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const tokenRefreshTimerRef = useRef<number | null>(null);
  const lastSourceKeyRef = useRef<string | null>(null);
  const lastSeekRevisionRef = useRef<number | null>(null);
  const audioErrorRecoveryRef = useRef(false);

  // YouTube IFrame Player refs (client_sync fallback when streamUrl === null).
  const ytPlayerRef = useRef<YouTubePlayer | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytReadyRef = useRef(false);
  const ytInitializingRef = useRef(false);
  const ytVideoIdRef = useRef<string | null>(null);
  const ytSessionRef = useRef(0);
  const ytLastDriftCheckRef = useRef(0);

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

  const destroyYouTubePlayer = useCallback(() => {
    ytSessionRef.current += 1;
    ytInitializingRef.current = false;
    ytReadyRef.current = false;
    ytVideoIdRef.current = null;
    const player = ytPlayerRef.current;
    ytPlayerRef.current = null;
    if (player) {
      try {
        player.stopVideo();
      } catch {
        // Ignore player teardown errors.
      }
      try {
        player.destroy();
      } catch {
        // Ignore player teardown errors.
      }
    }
    const host = ytHostRef.current;
    ytHostRef.current = null;
    if (host && host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }, []);

  const applyYouTubeAudioSettings = useCallback((player: YouTubePlayer) => {
    try {
      const vol = Math.round(clamp(volumeRef.current, 0, 1) * 100);
      player.setVolume(vol);
      if (mutedRef.current) {
        player.mute();
      } else {
        player.unMute();
      }
    } catch {
      // Ignore transient YT API errors before iframe settles.
    }
  }, []);

  const syncYouTubePlayback = useCallback(
    (player: YouTubePlayer, targetState: MusicRoomStateDto) => {
      if (!targetState.currentTrack) return;
      applyYouTubeAudioSettings(player);

      const videoId = targetState.currentTrack.id;
      const expected = expectedPositionMs(targetState, receiptPerfRef.current, performance.now());
      const targetSec = Math.max(0, expected / 1000);

      try {
        if (ytVideoIdRef.current !== videoId) {
          ytVideoIdRef.current = videoId;
          if (targetState.status === 'playing') {
            player.loadVideoById({ videoId, startSeconds: targetSec });
            player.playVideo();
          } else {
            player.cueVideoById({ videoId, startSeconds: targetSec });
            if (targetState.status === 'paused') {
              player.pauseVideo();
            }
          }
          return;
        }

        if (targetState.status === 'idle') {
          player.stopVideo();
          return;
        }

        if (targetState.status === 'loading') {
          player.pauseVideo();
          return;
        }

        const currentTimeSec = player.getCurrentTime();
        const driftMs = Number.isFinite(currentTimeSec)
          ? Math.abs(currentTimeSec * 1000 - expected)
          : 0;

        if (shouldCorrectDrift(driftMs, YOUTUBE_DRIFT_THRESHOLD_MS)) {
          player.seekTo(targetSec, true);
        }

        if (targetState.status === 'paused') {
          player.pauseVideo();
        } else if (targetState.status === 'playing') {
          player.playVideo();
        }
      } catch {
        // Ignore transient YT API errors.
      }
    },
    [applyYouTubeAudioSettings],
  );

  const scheduleEndedRecovery = useCallback(
    (snapshotRevision: number) => {
      const activeChannelId = channelIdRef.current;
      if (!activeChannelId) return;
      window.setTimeout(() => {
        const latest = stateRef.current;
        if (latest && latest.status === 'playing' && latest.revision === snapshotRevision) {
          void socketClient
            .emitWithAck(MUSIC_WS_EVENTS.STATE_GET, { channelId: activeChannelId })
            .catch(() => {});
          void refreshState();
        }
      }, 1000);
    },
    [refreshState],
  );

  const ensureYouTubePlayer = useCallback(
    (initialState: MusicRoomStateDto) => {
      if (!initialState.currentTrack) return;
      if (ytPlayerRef.current || ytInitializingRef.current) return;

      ytInitializingRef.current = true;
      const session = ++ytSessionRef.current;
      const initialVideoId = initialState.currentTrack.id;
      const initialTargetSec = Math.max(
        0,
        Math.floor(expectedPositionMs(initialState, receiptPerfRef.current, performance.now()) / 1000),
      );

      void loadYouTubeIframeApi().then((yt) => {
        if (session !== ytSessionRef.current) {
          return;
        }
        ytInitializingRef.current = false;

        const latest = stateRef.current;
        const activeChannel = channelIdRef.current;
        if (
          !yt ||
          !latest ||
          !activeChannel ||
          latest.channelId !== activeChannel ||
          latest.status === 'idle' ||
          !isClientSyncMode(latest)
        ) {
          return;
        }

        const { host, mount } = createHiddenYouTubeContainer();
        ytHostRef.current = host;
        ytVideoIdRef.current = latest.currentTrack?.id ?? initialVideoId;

        const player = new yt.Player(mount, {
          width: 1,
          height: 1,
          videoId: ytVideoIdRef.current,
          playerVars: {
            autoplay: latest.status === 'playing' ? 1 : 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            start: initialTargetSec,
          },
          events: {
            onReady: (event) => {
              const activeCh = channelIdRef.current;
              const current = stateRef.current;
              if (
                session !== ytSessionRef.current ||
                !activeCh ||
                !current ||
                current.channelId !== activeCh ||
                current.status === 'idle' ||
                !isClientSyncMode(current)
              ) {
                try {
                  event.target.stopVideo();
                } catch {
                  // Ignore.
                }
                try {
                  event.target.destroy();
                } catch {
                  // Ignore.
                }
                return;
              }
              ytPlayerRef.current = event.target;
              ytReadyRef.current = true;
              syncYouTubePlayback(event.target, current);
            },
            onStateChange: (event) => {
              if (session !== ytSessionRef.current) return;
              if (event.data === YT_STATE_PLAYING) {
                setAutoplayBlocked(false);
              } else if (event.data === YT_STATE_ENDED) {
                const current = stateRef.current;
                if (current) {
                  scheduleEndedRecovery(current.revision);
                }
              }
            },
            onError: () => {
              if (session !== ytSessionRef.current) return;
              const now = Date.now();
              if (!channelIdRef.current || now - lastRefreshAtRef.current < 10_000) return;
              lastRefreshAtRef.current = now;
              void refreshState();
            },
          },
        });

        ytPlayerRef.current = player;
      });
    },
    [refreshState, scheduleEndedRecovery, syncYouTubePlayback],
  );

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    channelIdRef.current = channelId;
  }, [channelId]);

  useEffect(() => {
    if (state) {
      receiptPerfRef.current = performance.now();
      setPositionMs(expectedPositionMs(state, receiptPerfRef.current, performance.now()));
    } else {
      setPositionMs(0);
    }
  }, [state]);

  useEffect(() => {
    volumeRef.current = volume;
    mutedRef.current = deafened || mutedLocal;
    const audio = ensureAudio();
    audio.volume = clamp(volume, 0, 1);
    audio.muted = deafened || mutedLocal;
    if (ytPlayerRef.current && ytReadyRef.current) {
      applyYouTubeAudioSettings(ytPlayerRef.current);
    }
  }, [deafened, mutedLocal, volume, ensureAudio, applyYouTubeAudioSettings]);

  // Token refresh before expiration (server_stream mode).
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
      const nowPerf = performance.now();
      if (current) {
        const expected = expectedPositionMs(current, receiptPerfRef.current, nowPerf);
        setPositionMs(expected);

        if (isClientSyncMode(current)) {
          const ytPlayer = ytPlayerRef.current;
          if (
            ytPlayer &&
            ytReadyRef.current &&
            current.status === 'playing' &&
            nowPerf - ytLastDriftCheckRef.current >= YOUTUBE_DRIFT_CHECK_INTERVAL_MS
          ) {
            ytLastDriftCheckRef.current = nowPerf;
            try {
              if (ytPlayer.getPlayerState() === YT_STATE_PLAYING) {
                const currentTimeSec = ytPlayer.getCurrentTime();
                if (Number.isFinite(currentTimeSec)) {
                  const driftMs = Math.abs(currentTimeSec * 1000 - expected);
                  if (shouldCorrectDrift(driftMs, YOUTUBE_DRIFT_THRESHOLD_MS)) {
                    ytPlayer.seekTo(expected / 1000, true);
                  }
                }
              }
            } catch {
              // Ignore transient YT API errors.
            }
          }
        } else {
          const audio = audioRef.current;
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

    if (!channelId || !state || state.channelId !== channelId) {
      clearTokenRefresh();
      stopAudio(true);
      destroyYouTubePlayer();
      setAutoplayBlocked(false);
      return;
    }

    if (state.status === 'idle' || !state.currentTrack) {
      clearTokenRefresh();
      stopAudio(true);
      destroyYouTubePlayer();
      setAutoplayBlocked(false);
      return;
    }

    // client_sync mode: streamUrl is null, reproduce via hidden YouTube IFrame Player.
    if (isClientSyncMode(state)) {
      stopAudio(false);
      if (state.status === 'loading') {
        if (ytPlayerRef.current && ytReadyRef.current) {
          try {
            ytPlayerRef.current.pauseVideo();
          } catch {
            // Ignore.
          }
        }
        setAutoplayBlocked(false);
        return;
      }

      if (ytPlayerRef.current && ytReadyRef.current) {
        syncYouTubePlayback(ytPlayerRef.current, state);
      } else {
        ensureYouTubePlayer(state);
      }
      return;
    }

    // server_stream mode: streamUrl is present, reproduce via native <audio>.
    destroyYouTubePlayer();

    if (state.status === 'loading') {
      audio.pause();
      setAutoplayBlocked(false);
      return;
    }

    const resolvedStreamUrl = resolveServerAssetUrl(state.streamUrl);
    const sourceKey = state.currentTrack.id;
    const hasCurrentSrc = Boolean(audio.getAttribute('src'));
    const needsNewSource =
      Boolean(resolvedStreamUrl) &&
      (lastSourceKeyRef.current !== sourceKey ||
        !hasCurrentSrc ||
        (audioErrorRecoveryRef.current && audio.getAttribute('src') !== resolvedStreamUrl));

    if (needsNewSource && resolvedStreamUrl) {
      audioErrorRecoveryRef.current = false;
      audio.src = resolvedStreamUrl;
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
  }, [
    channelId,
    state,
    ensureAudio,
    stopAudio,
    destroyYouTubePlayer,
    clearTokenRefresh,
    tryPlay,
    ensureYouTubePlayer,
    syncYouTubePlayback,
  ]);

  // Ended recovery for <audio>: ask server for authoritative state.
  useEffect(() => {
    const audio = ensureAudio();
    const onEnded = () => {
      const current = stateRef.current;
      if (!current || !channelId) return;
      scheduleEndedRecovery(current.revision);
    };
    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [channelId, ensureAudio, scheduleEndedRecovery]);

  // Error recovery for <audio> (refresh state once per 10s).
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
      const activeCh = channelIdRef.current;
      const current = stateRef.current;
      if (!activeCh || !current || !current.currentTrack || current.channelId !== activeCh) {
        return;
      }

      if (isClientSyncMode(current)) {
        const ytPlayer = ytPlayerRef.current;
        if (ytPlayer && ytReadyRef.current) {
          syncYouTubePlayback(ytPlayer, current);
        }
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;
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
  }, [tryPlay, syncYouTubePlayback]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      clearTokenRefresh();
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      destroyYouTubePlayer();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      audioRef.current = null;
    };
  }, [clearTokenRefresh, destroyYouTubePlayer]);

  const unlockAudio = useCallback(async () => {
    const activeCh = channelIdRef.current;
    const current = stateRef.current;
    if (!activeCh || !current || current.channelId !== activeCh) return;
    if (isClientSyncMode(current)) {
      const ytPlayer = ytPlayerRef.current;
      if (ytPlayer && ytReadyRef.current && current) {
        syncYouTubePlayback(ytPlayer, current);
        setAutoplayBlocked(false);
      }
      return;
    }

    const audio = ensureAudio();
    if (current) {
      const expected = expectedPositionMs(current, receiptPerfRef.current, performance.now());
      if (
        audio.readyState >= 1 &&
        !audio.seeking &&
        shouldCorrectDrift(Math.abs(audio.currentTime * 1000 - expected))
      ) {
        audio.currentTime = expected / 1000;
      }
    }
    await tryPlay();
  }, [ensureAudio, tryPlay, syncYouTubePlayback]);

  return { positionMs, autoplayBlocked, unlockAudio };
}
