import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MUSIC_WS_EVENTS, type MusicRoomStateDto } from '@voxa/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceBridgeContext, type VoiceBridgeValue } from '../../../shared/domain/voice-bridge';
import { MusicProvider } from '../application/music.context';
import { MusicMiniPlayer } from './MusicMiniPlayer';
import { MusicPanel } from './MusicPanel';

const CH_ID = '11111111-1111-4111-8111-111111111111';

const { mockSocket, mockMusicApi } = vi.hoisted(() => {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const emitWithAck = vi.fn();
  return {
    mockSocket: {
      listeners,
      emitWithAck,
      on: vi.fn((event: string, fn: (payload: unknown) => void) => {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(fn);
        return () => {
          set?.delete(fn);
        };
      }),
      off: vi.fn((event: string, fn: (payload: unknown) => void) => {
        listeners.get(event)?.delete(fn);
      }),
      emitServer(event: string, payload: unknown) {
        for (const fn of listeners.get(event) ?? []) {
          fn(payload);
        }
      },
      reset() {
        listeners.clear();
        emitWithAck.mockReset();
      },
    },
    mockMusicApi: {
      getState: vi.fn(),
      search: vi.fn(),
    },
  };
});

vi.mock('../../../shared/infrastructure/realtime/socket-client', () => ({
  socketClient: mockSocket,
}));

vi.mock('../infrastructure/music.api', () => ({
  musicApi: mockMusicApi,
}));

class FakeAudio {
  static instances: FakeAudio[] = [];
  preload = '';
  volume = 1;
  muted = false;
  paused = true;
  seeking = false;
  readyState = 4;
  currentTime = 0;
  private srcValue: string | null = null;
  private handlers = new Map<string, Set<() => void>>();

  play = vi.fn(async () => {
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  load = vi.fn();

  constructor() {
    FakeAudio.instances.push(this);
  }

  get src() {
    return this.srcValue ?? '';
  }

  set src(val: string) {
    this.srcValue = val;
  }

  getAttribute(name: string) {
    if (name === 'src') return this.srcValue;
    return null;
  }

  removeAttribute(name: string) {
    if (name === 'src') this.srcValue = null;
  }

  addEventListener(event: string, fn: () => void) {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(fn);
  }

  removeEventListener(event: string, fn: () => void) {
    this.handlers.get(event)?.delete(fn);
  }

  dispatch(event: string) {
    for (const fn of this.handlers.get(event) ?? []) {
      fn();
    }
  }
}

function makeTrack(
  overrides: Partial<NonNullable<MusicRoomStateDto['currentTrack']>> = {},
): NonNullable<MusicRoomStateDto['currentTrack']> {
  return {
    id: 'dQw4w9WgXcQ',
    source: 'youtube',
    title: 'Never Gonna Give You Up',
    channelName: 'Rick Astley',
    durationSec: 213,
    thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    requestedBy: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      displayName: 'Diego',
    },
    addedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

function makeRoomState(overrides: Partial<MusicRoomStateDto> = {}): MusicRoomStateDto {
  return {
    channelId: CH_ID,
    status: 'idle',
    revision: 1,
    currentTrack: null,
    queue: [],
    maxQueueSize: 30,
    positionMs: 0,
    durationMs: 0,
    startedAtServerMs: null,
    pausedPositionMs: 0,
    serverNowMs: 1_700_000_010_000,
    streamUrl: null,
    streamTokenExpiresAtMs: null,
    audioMimeType: null,
    lastError: null,
    ...overrides,
  };
}

function makeVoiceBridge(overrides: Partial<VoiceBridgeValue> = {}): VoiceBridgeValue {
  return {
    enabled: true,
    activeChannelId: CH_ID,
    activeChannelName: 'Sala Geral',
    roomState: null,
    occupancyByChannel: {},
    joiningChannelId: null,
    muted: false,
    deafened: false,
    screenSharing: false,
    stageExpanded: false,
    error: null,
    joinChannel: vi.fn(),
    leaveChannel: vi.fn(),
    toggleMute: vi.fn(),
    toggleDeafen: vi.fn(),
    startScreenShare: vi.fn(),
    stopScreenShare: vi.fn(),
    setStageExpanded: vi.fn(),
    toggleStageExpanded: vi.fn(),
    clearError: vi.fn(),
    ...overrides,
  };
}

describe('MusicModule (MusicProvider + MusicMiniPlayer + MusicPanel)', () => {
  const originalAudio = globalThis.Audio;
  const originalRtc = globalThis.RTCPeerConnection;
  let memoryStorage: Storage;

  beforeEach(() => {
    const store = new Map<string, string>();
    memoryStorage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => (store.has(key) ? (store.get(key) ?? null) : null),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
    };
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
    FakeAudio.instances = [];
    mockSocket.reset();
    mockMusicApi.getState.mockReset();
    mockMusicApi.search.mockReset();
    globalThis.Audio = FakeAudio as unknown as typeof Audio;
    globalThis.RTCPeerConnection = vi.fn() as unknown as typeof RTCPeerConnection;
  });

  afterEach(() => {
    globalThis.Audio = originalAudio;
    globalThis.RTCPeerConnection = originalRtc;
    vi.restoreAllMocks();
  });

  it('opens panel from idle dock trigger, expands voice stage, searches, rejects invalid URLs and queues track via WS', async () => {
    const user = userEvent.setup();
    const setStageExpanded = vi.fn();
    mockMusicApi.getState.mockResolvedValue(makeRoomState({ status: 'idle', revision: 1 }));
    mockMusicApi.search.mockResolvedValue({
      results: [
        {
          id: 'dQw4w9WgXcQ',
          title: 'Never Gonna Give You Up',
          channelName: 'Rick Astley',
          durationSec: 213,
          thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
          sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        },
      ],
    });
    mockSocket.emitWithAck.mockResolvedValue({
      ok: true,
      data: {
        state: makeRoomState({
          status: 'loading',
          revision: 2,
          currentTrack: makeTrack(),
        }),
        addedTrack: makeTrack(),
      },
    });

    render(
      <VoiceBridgeContext.Provider value={makeVoiceBridge({ setStageExpanded })}>
        <MusicProvider>
          <MusicMiniPlayer />
          <MusicPanel />
        </MusicProvider>
      </VoiceBridgeContext.Provider>,
    );

    const dockBtn = await screen.findByRole('button', { name: 'Abrir música da sala' });
    await user.click(dockBtn);
    expect(setStageExpanded).toHaveBeenCalledWith(true);
    expect(screen.getByText('Nada tocando agora')).toBeInTheDocument();

    const searchInput = screen.getByRole('textbox', {
      name: /buscar no youtube ou colar link/i,
    });

    // Invalid URL should fail inline without network call.
    await user.type(searchInput, 'https://example.com/not-youtube{Enter}');
    expect(await screen.findByText(/link do youtube não é válido/i)).toBeInTheDocument();
    expect(mockMusicApi.search).not.toHaveBeenCalled();

    // Valid text search calls REST API and lists results.
    await user.clear(searchInput);
    await user.type(searchInput, 'rick astley{Enter}');
    expect(await screen.findByText('Never Gonna Give You Up')).toBeInTheDocument();
    expect(mockMusicApi.search).toHaveBeenCalledWith(CH_ID, 'rick astley', expect.any(AbortSignal));

    // Clicking add emits WS queue:add and switches mini-player to loading state (play/pause disabled).
    const addBtn = screen.getByRole('button', { name: /adicionar never gonna give you up/i });
    await user.click(addBtn);

    expect(mockSocket.emitWithAck).toHaveBeenCalledWith(
      MUSIC_WS_EVENTS.QUEUE_ADD,
      {
        channelId: CH_ID,
        trackId: 'dQw4w9WgXcQ',
      },
      expect.any(Number),
    );

    await waitFor(() => {
      expect(screen.getAllByText('Preparando áudio…').length).toBeGreaterThan(0);
    });
    const miniPlayBtns = screen.getAllByRole('button', { name: 'Retomar música' });
    expect(miniPlayBtns.every((btn) => (btn as HTMLButtonElement).disabled)).toBe(true);
    expect(globalThis.RTCPeerConnection).not.toHaveBeenCalled();
  }, 15_000);

  it('handles autoplay block/unlock, respects deafened without changing stored mute, and keeps healthy audio on token refresh', async () => {
    const user = userEvent.setup();
    const playingState = makeRoomState({
      status: 'playing',
      revision: 3,
      currentTrack: makeTrack(),
      startedAtServerMs: 1_700_000_005_000,
      serverNowMs: 1_700_000_010_000,
      streamUrl: `/api/v1/music/rooms/${CH_ID}/stream/dQw4w9WgXcQ?token=tok1`,
      streamTokenExpiresAtMs: 1_700_000_900_000,
    });
    mockMusicApi.getState.mockResolvedValue(playingState);

    let blockNextPlay = true;

    const voice = makeVoiceBridge({ deafened: false });
    const { rerender } = render(
      <VoiceBridgeContext.Provider value={voice}>
        <MusicProvider>
          <MusicMiniPlayer />
          <MusicPanel />
        </MusicProvider>
      </VoiceBridgeContext.Provider>,
    );

    const audio = FakeAudio.instances[0];
    expect(audio).toBeDefined();
    audio.play.mockImplementation(async () => {
      if (blockNextPlay) {
        blockNextPlay = false;
        throw new DOMException('Autoplay blocked', 'NotAllowedError');
      }
      audio.paused = false;
    });

    // Open panel and broadcast playing state so play() rejects with NotAllowedError.
    await user.click(await screen.findByRole('button', { name: 'Abrir painel de música' }));
    act(() => {
      mockSocket.emitServer(MUSIC_WS_EVENTS.STATE_UPDATED, {
        ...playingState,
        revision: 4,
      });
    });

    const unlockBtn = await screen.findByRole('button', { name: 'Ativar som da música' });
    await user.click(unlockBtn);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Ativar som da música' })).not.toBeInTheDocument();
    });
    expect(audio.paused).toBe(false);

    // Token refresh with same track id must NOT call load() again on healthy playback.
    const loadCountBeforeRefresh = audio.load.mock.calls.length;
    act(() => {
      mockSocket.emitServer(MUSIC_WS_EVENTS.STATE_UPDATED, {
        ...playingState,
        revision: 5,
        streamUrl: `/api/v1/music/rooms/${CH_ID}/stream/dQw4w9WgXcQ?token=tok2`,
      });
    });
    expect(audio.load.mock.calls.length).toBe(loadCountBeforeRefresh);

    // Deafening forces audio.muted = true without modifying persisted localStorage mute.
    rerender(
      <VoiceBridgeContext.Provider value={makeVoiceBridge({ deafened: true })}>
        <MusicProvider>
          <MusicMiniPlayer />
          <MusicPanel />
        </MusicProvider>
      </VoiceBridgeContext.Provider>,
    );
    await waitFor(() => {
      expect(audio.muted).toBe(true);
    });
    expect(window.localStorage.getItem('voxa.music.muted')).toBeNull();
  });

  it('expõe aria-label, aria-pressed nos controles de estado alternável e fecha painel com Esc devolvendo foco', async () => {
    const user = userEvent.setup();
    const playingState = makeRoomState({
      status: 'playing',
      revision: 1,
      currentTrack: makeTrack(),
      startedAtServerMs: 1_700_000_005_000,
      serverNowMs: 1_700_000_010_000,
      durationMs: 213_000,
      streamUrl: `/api/v1/music/rooms/${CH_ID}/stream/dQw4w9WgXcQ?token=tok1`,
    });
    mockMusicApi.getState.mockResolvedValue(playingState);

    render(
      <VoiceBridgeContext.Provider value={makeVoiceBridge()}>
        <MusicProvider>
          <MusicMiniPlayer />
          <MusicPanel />
        </MusicProvider>
      </VoiceBridgeContext.Provider>,
    );

    const openPanelBtn = await screen.findByRole('button', { name: 'Abrir painel de música' });
    expect(openPanelBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(openPanelBtn);
    expect(openPanelBtn).toHaveAttribute('aria-pressed', 'true');

    const pauseButtons = screen.getAllByRole('button', { name: 'Pausar música' });
    expect(pauseButtons.length).toBeGreaterThanOrEqual(2);
    for (const btn of pauseButtons) {
      expect(btn).toHaveAttribute('aria-pressed', 'true');
    }

    expect(screen.getByRole('button', { name: 'Parar música' })).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Volume da música' })).toHaveAttribute('aria-valuetext');

    const muteBtn = screen.getByRole('button', { name: 'Silenciar música' });
    expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
    await user.click(muteBtn);
    const unmuteBtn = screen.getByRole('button', { name: 'Ativar som da música do bot' });
    expect(unmuteBtn).toHaveAttribute('aria-pressed', 'true');

    // Esc dentro do painel recolhe e devolve foco ao botão do cabeçalho
    unmuteBtn.focus();
    await user.keyboard('{Escape}');
    const expandBtn = screen.getAllByRole('button', { name: 'Expandir painel de música' })[0];
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    expect(expandBtn).toHaveFocus();
  });
});
