export interface YouTubePlayerVars {
  autoplay?: 0 | 1;
  controls?: 0 | 1;
  disablekb?: 0 | 1;
  fs?: 0 | 1;
  modestbranding?: 0 | 1;
  playsinline?: 0 | 1;
  rel?: 0 | 1;
  start?: number;
}

export interface YouTubePlayerEvent {
  target: YouTubePlayer;
  data?: number;
}

export interface YouTubePlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId?: string;
  playerVars?: YouTubePlayerVars;
  events?: {
    onReady?: (event: YouTubePlayerEvent) => void;
    onStateChange?: (event: YouTubePlayerEvent) => void;
    onError?: (event: YouTubePlayerEvent) => void;
  };
}

export interface YouTubePlayer {
  loadVideoById: (options: { videoId: string; startSeconds?: number } | string, startSeconds?: number) => void;
  cueVideoById: (options: { videoId: string; startSeconds?: number } | string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

export interface YouTubeNamespace {
  Player: new (element: HTMLElement | string, options: YouTubePlayerOptions) => YouTubePlayer;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YT_STATE_ENDED = 0;
export const YT_STATE_PLAYING = 1;
export const YT_IFRAME_API_URL = 'https://www.youtube.com/iframe_api';

let apiLoadPromise: Promise<YouTubeNamespace | null> | null = null;

function isJsdomEnvironment(): boolean {
  if (typeof navigator === 'undefined') return true;
  return /jsdom/i.test(navigator.userAgent ?? '');
}

/**
 * Loads the YouTube IFrame Player API lazily at most once in real browser environments.
 * If `window.YT.Player` is already available (e.g. already loaded or mocked in tests),
 * resolves immediately. In JSDOM/test environments without a mock, resolves to `null`
 * without injecting external `<script>` tags.
 */
export function loadYouTubeIframeApi(): Promise<YouTubeNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (isJsdomEnvironment()) {
    return Promise.resolve(null);
  }

  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YouTubeNamespace | null>((resolve) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    let settled = false;

    const finish = (ns: YouTubeNamespace | null) => {
      if (settled) return;
      settled = true;
      if (!ns) {
        apiLoadPromise = null;
      }
      resolve(ns);
    };

    window.onYouTubeIframeAPIReady = () => {
      try {
        previousReady?.();
      } catch {
        // Ignore errors from any prior global handler.
      }
      finish(window.YT?.Player ? window.YT : null);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YT_IFRAME_API_URL}"]`,
    );
    if (existingScript) {
      if (window.YT?.Player) {
        finish(window.YT);
      }
      return;
    }

    const script = document.createElement('script');
    script.src = YT_IFRAME_API_URL;
    script.async = true;
    script.onerror = () => finish(null);
    document.head.appendChild(script);
  });

  return apiLoadPromise;
}

/**
 * Creates a hidden 1x1px host container for the YouTube IFrame player.
 */
export function createHiddenYouTubeContainer(): {
  host: HTMLDivElement;
  mount: HTMLDivElement;
} {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.dataset.voxaYtPlayer = 'true';
  host.style.position = 'fixed';
  host.style.width = '1px';
  host.style.height = '1px';
  host.style.left = '-9999px';
  host.style.top = '-9999px';
  host.style.opacity = '0';
  host.style.pointerEvents = 'none';
  host.style.overflow = 'hidden';

  const mount = document.createElement('div');
  host.appendChild(mount);
  document.body.appendChild(host);

  return { host, mount };
}

export function resetYouTubeIframeLoaderForTests(): void {
  apiLoadPromise = null;
}
