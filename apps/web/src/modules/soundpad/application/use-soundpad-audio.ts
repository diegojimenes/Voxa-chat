import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveServerAssetUrl } from '../../../shared/infrastructure/http/server-url';
import { clampSoundpadVolume } from '../domain/soundpad-storage';

interface UseSoundpadAudioOptions {
  volume: number;
  mutedLocal: boolean;
  deafened: boolean;
  onPlaybackEnded?: () => void;
}

export interface UseSoundpadAudioResult {
  autoplayBlocked: boolean;
  playEffect: (audioUrl: string) => Promise<void>;
  stopAll: () => void;
  unlockAutoplay: () => Promise<void>;
  dismissAutoplayBlocked: () => void;
}

export function useSoundpadAudio(
  options: UseSoundpadAudioOptions,
): UseSoundpadAudioResult {
  const { volume, mutedLocal, deafened, onPlaybackEnded } = options;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blockedPendingRef = useRef<{ url: string; expiresAt: number } | null>(null);
  const onEndedRef = useRef(onPlaybackEnded);
  onEndedRef.current = onPlaybackEnded;

  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const ensureAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.onended = () => {
        onEndedRef.current?.();
      };
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = clampSoundpadVolume(volume);
    audio.muted = deafened || mutedLocal;
  }, [volume, mutedLocal, deafened]);

  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.onended = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    };
  }, []);

  const stopAll = useCallback(() => {
    blockedPendingRef.current = null;
    setAutoplayBlocked(false);
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  const playEffect = useCallback(
    async (audioUrl: string): Promise<void> => {
      const resolvedUrl = resolveServerAssetUrl(audioUrl);
      const audio = ensureAudio();
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Ignora se currentTime ainda não estiver pronto
      }
      audio.src = resolvedUrl;
      audio.volume = clampSoundpadVolume(volume);
      audio.muted = deafened || mutedLocal;

      if (typeof audio.play !== 'function') return;

      try {
        const result = audio.play();
        if (result && typeof result.then === 'function') {
          await result;
        }
        blockedPendingRef.current = null;
        setAutoplayBlocked(false);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          blockedPendingRef.current = {
            url: resolvedUrl,
            expiresAt: Date.now() + 8_000,
          };
          setAutoplayBlocked(true);
        }
      }
    },
    [deafened, ensureAudio, mutedLocal, volume],
  );

  const unlockAutoplay = useCallback(async (): Promise<void> => {
    const pending = blockedPendingRef.current;
    blockedPendingRef.current = null;
    setAutoplayBlocked(false);

    if (pending && Date.now() <= pending.expiresAt) {
      await playEffect(pending.url);
    }
  }, [playEffect]);

  const dismissAutoplayBlocked = useCallback(() => {
    blockedPendingRef.current = null;
    setAutoplayBlocked(false);
  }, []);

  return {
    autoplayBlocked,
    playEffect,
    stopAll,
    unlockAutoplay,
    dismissAutoplayBlocked,
  };
}
