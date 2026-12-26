import type { MusicRoomStateDto } from '@voxa/contracts';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetYouTubeIframeLoaderForTests,
  YT_STATE_PLAYING,
  type YouTubePlayer,
  type YouTubePlayerOptions,
} from '../infrastructure/youtube-iframe';
import { useMusicAudio } from './use-music-audio';

vi.mock('../../../shared/infrastructure/realtime/socket-client', () => ({
  socketClient: {
    emitWithAck: vi.fn().mockResolvedValue({}),
  },
}));

function makeState(overrides: Partial<MusicRoomStateDto> = {}): MusicRoomStateDto {
  return {
    channelId: 'voice-1',
    revision: 1,
    status: 'playing',
    currentTrack: {
      id: 'dQw4w9WgXcQ',
      source: 'youtube',
      title: 'Test Track',
      channelName: 'Test Channel',
      durationSec: 200,
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      requestedBy: { id: 'u1', displayName: 'Diego' },
      addedAtMs: 1_000,
    },
    queue: [],
    maxQueueSize: 30,
    startedAtServerMs: 10_000,
    pausedPositionMs: null,
    serverNowMs: 25_000, // 15s elapsed
    positionMs: 15_000,
    durationMs: 200_000,
    streamUrl: null,
    streamTokenExpiresAtMs: null,
    audioMimeType: null,
    lastError: null,
    ...overrides,
  };
}

interface HarnessProps {
  state: MusicRoomStateDto | null;
  channelId: string | null;
  deafened?: boolean;
  volume?: number;
  mutedLocal?: boolean;
}

function AudioHarness({
  state,
  channelId,
  deafened = false,
  volume = 0.75,
  mutedLocal = false,
}: HarnessProps) {
  useMusicAudio({
    state,
    channelId,
    deafened,
    volume,
    mutedLocal,
    refreshState: vi.fn().mockResolvedValue(undefined),
  });
  return null;
}

function createMockPlayer(currentTimeSec = 15): YouTubePlayer & {
  _setCurrentTime: (sec: number) => void;
} {
  let time = currentTimeSec;
  return {
    _setCurrentTime: (sec: number) => {
      time = sec;
    },
    loadVideoById: vi.fn(),
    cueVideoById: vi.fn(),
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    stopVideo: vi.fn(),
    seekTo: vi.fn(),
    getCurrentTime: vi.fn(() => time),
    getPlayerState: vi.fn(() => YT_STATE_PLAYING),
    setVolume: vi.fn(),
    mute: vi.fn(),
    unMute: vi.fn(),
    destroy: vi.fn(),
  };
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('useMusicAudio (client_sync YouTube IFrame fallback)', () => {
  beforeEach(() => {
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    resetYouTubeIframeLoaderForTests();
    delete window.YT;
    delete window.onYouTubeIframeAPIReady;
    document.querySelectorAll('[data-voxa-yt-player="true"]').forEach((el) => el.remove());
    document.querySelectorAll('script[src*="youtube.com/iframe_api"]').forEach((el) => el.remove());
  });

  afterEach(() => {
    delete window.YT;
    delete window.onYouTubeIframeAPIReady;
    vi.restoreAllMocks();
  });

  it('does not crash or inject external scripts in JSDOM when window.YT is absent', async () => {
    const { unmount } = render(<AudioHarness state={makeState()} channelId="voice-1" />);
    await flushMicrotasks();

    expect(document.querySelector('script[src*="youtube.com/iframe_api"]')).toBeNull();
    expect(document.querySelector('[data-voxa-yt-player="true"]')).toBeNull();
    unmount();
  });

  it('keeps native <audio> playback and does not create YT.Player in server_stream mode', async () => {
    const playerCtor = vi.fn();
    window.YT = {
      Player: playerCtor as unknown as NonNullable<Window['YT']>['Player'],
    };

    const playSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const loadSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'load')
      .mockImplementation(() => {});
    const pauseSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});

    const { unmount } = render(
      <AudioHarness
        state={makeState({ streamUrl: 'https://api.voxa.test/music/stream/123' })}
        channelId="voice-1"
      />,
    );
    await flushMicrotasks();

    expect(playerCtor).not.toHaveBeenCalled();
    expect(loadSpy).toHaveBeenCalled();
    expect(playSpy).toHaveBeenCalled();
    unmount();
    expect(pauseSpy).toHaveBeenCalled();
  });

  it('syncs YT.Player play, pause, seek (>2.5s drift), volume, mute and cleans up on idle/leave', async () => {
    const mockPlayer = createMockPlayer(15);
    let capturedOptions: YouTubePlayerOptions | null = null;

    class MockYTPlayer {
      constructor(_el: HTMLElement | string, options: YouTubePlayerOptions) {
        capturedOptions = options;
        return mockPlayer;
      }
    }

    window.YT = {
      Player: MockYTPlayer as unknown as NonNullable<Window['YT']>['Player'],
    };

    const { rerender, unmount } = render(
      <AudioHarness state={makeState()} channelId="voice-1" volume={0.62} mutedLocal={false} />,
    );
    await flushMicrotasks();

    const host = document.querySelector<HTMLDivElement>('[data-voxa-yt-player="true"]');
    expect(host).not.toBeNull();
    expect(host?.style.width).toBe('1px');
    expect(host?.style.height).toBe('1px');
    expect(host?.style.position).toBe('fixed');
    expect(host?.style.opacity).toBe('0');
    expect(host?.style.pointerEvents).toBe('none');
    expect(capturedOptions).not.toBeNull();
    expect(capturedOptions!.videoId).toBe('dQw4w9WgXcQ');

    // Trigger onReady -> should apply volume, unMute and playVideo
    act(() => {
      capturedOptions!.events?.onReady?.({ target: mockPlayer });
    });

    expect(mockPlayer.setVolume).toHaveBeenCalledWith(62);
    expect(mockPlayer.unMute).toHaveBeenCalled();
    expect(mockPlayer.playVideo).toHaveBeenCalled();
    expect(mockPlayer.seekTo).not.toHaveBeenCalled(); // drift is ~0s (<= 2.5s)

    // Volume & deafened change -> setVolume + mute
    rerender(
      <AudioHarness state={makeState()} channelId="voice-1" volume={0.35} deafened={true} />,
    );
    expect(mockPlayer.setVolume).toHaveBeenCalledWith(35);
    expect(mockPlayer.mute).toHaveBeenCalled();

    // Drift > 2.5s on state update -> seekTo(targetSec, true)
    mockPlayer._setCurrentTime(10);
    rerender(
      <AudioHarness
        state={makeState({ revision: 2, startedAtServerMs: 10_000, serverNowMs: 30_000 })}
        channelId="voice-1"
        volume={0.35}
        deafened={true}
      />,
    );
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(expect.closeTo(20, 0), true);

    // Pause -> pauseVideo()
    rerender(
      <AudioHarness
        state={makeState({
          revision: 3,
          status: 'paused',
          pausedPositionMs: 20_000,
        })}
        channelId="voice-1"
        volume={0.35}
        deafened={true}
      />,
    );
    expect(mockPlayer.pauseVideo).toHaveBeenCalled();

    // Idle -> stopVideo() + destroy() + container removed
    rerender(
      <AudioHarness
        state={makeState({
          revision: 4,
          status: 'idle',
          currentTrack: null,
        })}
        channelId="voice-1"
      />,
    );
    expect(mockPlayer.stopVideo).toHaveBeenCalled();
    expect(mockPlayer.destroy).toHaveBeenCalled();
    expect(document.querySelector('[data-voxa-yt-player="true"]')).toBeNull();

    unmount();
  });

  it('destroys YT.Player when leaving voice channel (channelId becomes null)', async () => {
    const mockPlayer = createMockPlayer(5);
    let capturedOptions: YouTubePlayerOptions | null = null;

    class MockYTPlayer {
      constructor(_el: HTMLElement | string, options: YouTubePlayerOptions) {
        capturedOptions = options;
        return mockPlayer;
      }
    }

    window.YT = {
      Player: MockYTPlayer as unknown as NonNullable<Window['YT']>['Player'],
    };

    const { rerender, unmount } = render(
      <AudioHarness state={makeState()} channelId="voice-1" />,
    );
    await flushMicrotasks();
    act(() => {
      capturedOptions?.events?.onReady?.({ target: mockPlayer });
    });

    rerender(<AudioHarness state={makeState()} channelId={null} />);

    expect(mockPlayer.stopVideo).toHaveBeenCalled();
    expect(mockPlayer.destroy).toHaveBeenCalled();
    expect(document.querySelector('[data-voxa-yt-player="true"]')).toBeNull();
    unmount();
  });

  it('does not start playback if channelId becomes null before YT.Player onReady fires', async () => {
    const mockPlayer = createMockPlayer(5);
    let capturedOptions: YouTubePlayerOptions | null = null;

    class MockYTPlayer {
      constructor(_el: HTMLElement | string, options: YouTubePlayerOptions) {
        capturedOptions = options;
        return mockPlayer;
      }
    }

    window.YT = {
      Player: MockYTPlayer as unknown as NonNullable<Window['YT']>['Player'],
    };

    const { rerender, unmount } = render(
      <AudioHarness state={makeState()} channelId="voice-1" />,
    );
    await flushMicrotasks();

    // User leaves voice (e.g. VoiceSessionReplaced from Rust client) BEFORE onReady fires.
    rerender(<AudioHarness state={makeState()} channelId={null} />);

    // Late onReady callback must immediately stop & destroy without calling playVideo.
    act(() => {
      capturedOptions?.events?.onReady?.({ target: mockPlayer });
    });

    expect(mockPlayer.playVideo).not.toHaveBeenCalled();
    expect(mockPlayer.stopVideo).toHaveBeenCalled();
    expect(mockPlayer.destroy).toHaveBeenCalled();
    unmount();
  });
});
