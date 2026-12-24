import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VOICE_WS_EVENTS } from '@voxa/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import { VoiceProvider } from '../application/voice.context';
import { NOISE_SUPPRESSION_STORAGE_KEY } from '../domain/noise-suppression';
import { VoiceStage } from './VoiceStage';
import { VoiceStatusBar } from './VoiceStatusBar';

const CH_ID = '11111111-1111-4111-8111-111111111111';
const SAMPLE_USER = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  username: 'diego_dev',
  displayName: 'Diego Dev',
  email: 'diego@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

class MockTrack {
  enabled = true;
  contentHint = '';
  onended: (() => void) | null = null;
  stop = vi.fn();
  constructor(public readonly kind: 'audio' | 'video') {}
}

class MockMediaStream {
  constructor(public readonly tracks: MockTrack[]) {}
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
}

function createMockSocket() {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const emitWithAck = vi.fn();

  const socket = {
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
    emitWithAck,
  } as unknown as SocketClient;

  return { socket, emitWithAck };
}

function JoinTrigger() {
  const { joinChannel, setStageExpanded } = useVoiceBridge();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void joinChannel(CH_ID, 'Sala Geral');
        }}
      >
        Entrar Sala
      </button>
      <button
        type="button"
        onClick={() => setStageExpanded?.(true)}
      >
        Abrir Palco Teste
      </button>
    </>
  );
}

describe('NoiseSuppressionControl + VoiceProvider (Onda 24)', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('alterna Desligado/Padrão/Forte ao vivo via replaceTrack, persiste no localStorage, fecha com Esc sem recolher VoiceStage e limpa ao sair', async () => {
    const user = userEvent.setup();
    const rawTrackStandard = new MockTrack('audio');
    const rawTrackOff = new MockTrack('audio');
    const strongOutputTrack = new MockTrack('audio');
    const replaceTrackMock = vi.fn().mockResolvedValue(undefined);
    const closeAudioCtx = vi.fn().mockResolvedValue(undefined);

    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(new MockMediaStream([rawTrackStandard]))
      .mockResolvedValueOnce(new MockMediaStream([rawTrackOff]));

    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia },
    });

    const FakeAudioContext = vi.fn().mockImplementation(() => ({
      currentTime: 0,
      createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
      createBiquadFilter: vi.fn(() => ({
        type: 'lowpass',
        frequency: { value: 0 },
        Q: { value: 0 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createDynamicsCompressor: vi.fn(() => ({
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createAnalyser: vi.fn(() => ({
        fftSize: 512,
        frequencyBinCount: 256,
        getFloatTimeDomainData: vi.fn(),
        getByteTimeDomainData: vi.fn(),
        disconnect: vi.fn(),
      })),
      createGain: vi.fn(() => ({
        gain: { value: 1, setTargetAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
      })),
      createMediaStreamDestination: vi.fn(() => ({
        stream: new MockMediaStream([strongOutputTrack]),
      })),
      close: closeAudioCtx,
    }));
    vi.stubGlobal('AudioContext', FakeAudioContext);

    const FakeRTCPeerConnection = vi.fn().mockImplementation(() => ({
      signalingState: 'stable',
      iceConnectionState: 'connected',
      connectionState: 'connected',
      addTrack: vi.fn((track: MockTrack) => ({
        track,
        replaceTrack: replaceTrackMock,
        getParameters: () => ({ encodings: [{}] }),
        setParameters: vi.fn().mockResolvedValue(undefined),
      })),
      addTransceiver: vi.fn(),
      createOffer: vi.fn().mockResolvedValue({ type: 'offer', sdp: 'sdp' }),
      setLocalDescription: vi.fn().mockResolvedValue(undefined),
      close: vi.fn(),
    }));
    vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection);

    const { socket, emitWithAck } = createMockSocket();
    emitWithAck.mockImplementation(async (event: string) => {
      if (event === VOICE_WS_EVENTS.JOIN) {
        return {
          ok: true,
          data: {
            iceServers: [],
            room: {
              channelId: CH_ID,
              maxParticipants: 10,
              activeScreenShareUserId: null,
              participants: [
                {
                  userId: SAMPLE_USER.id,
                  username: SAMPLE_USER.username,
                  displayName: SAMPLE_USER.displayName,
                  avatarUrl: null,
                  muted: false,
                  deafened: false,
                  speaking: false,
                  screenSharing: false,
                  joinedAt: '2026-12-24T00:00:00.000Z',
                },
                {
                  userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
                  username: 'ana',
                  displayName: 'Ana',
                  avatarUrl: null,
                  muted: false,
                  deafened: false,
                  speaking: false,
                  screenSharing: false,
                  joinedAt: '2026-12-24T00:00:01.000Z',
                },
              ],
            },
          },
        };
      }
      return { ok: true, data: {} };
    });

    const { unmount } = render(
      <AuthProvider api={{} as AuthApi} initialUser={SAMPLE_USER} initialToken="tok">
        <VoiceProvider socket={socket}>
          <JoinTrigger />
          <VoiceStage />
          <VoiceStatusBar />
        </VoiceProvider>
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /entrar sala/i }));
    await user.click(screen.getByRole('button', { name: /abrir palco teste/i }));

    expect(
      screen.getByRole('region', { name: /palco da sala de voz/i }),
    ).toBeInTheDocument();

    // Abre o popover pelo gatilho da Ilha de Voz
    const trigger = screen
      .getAllByRole('button', { name: /supressor de ruído: padrão/i })[1]!;
    await user.click(trigger);

    expect(
      await screen.findByRole('dialog', { name: /supressor de ruído/i }),
    ).toBeInTheDocument();

    // Troca para Forte -> reusa rawStream (getUserMedia continua com 1 chamada) e chama replaceTrack
    await user.click(screen.getByRole('radio', { name: /forte/i }));
    await waitFor(() => {
      expect(replaceTrackMock).toHaveBeenCalledWith(strongOutputTrack);
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(NOISE_SUPPRESSION_STORAGE_KEY)).toBe('strong');

    // Troca para Desligado -> adquire nova rawStream com constraints off e chama replaceTrack
    await user.click(screen.getByRole('radio', { name: /desligado/i }));
    await waitFor(() => {
      expect(replaceTrackMock).toHaveBeenCalledWith(rawTrackOff);
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(window.localStorage.getItem(NOISE_SUPPRESSION_STORAGE_KEY)).toBe('off');
    expect(rawTrackStandard.stop).toHaveBeenCalled();

    // Mutar e reabrir popover mostra nota informativa
    await user.click(screen.getByRole('button', { name: /silenciar microfone/i }));
    await user.click(
      screen.getAllByRole('button', { name: /supressor de ruído: desligado/i })[1]!,
    );
    expect(
      await screen.findByText(/microfone silenciado — o filtro será aplicado/i),
    ).toBeInTheDocument();

    // Esc fecha o popover sem recolher o VoiceStage
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: /supressor de ruído/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: /palco da sala de voz/i }),
    ).toBeInTheDocument();

    act(() => {
      unmount();
    });
    expect(rawTrackOff.stop).toHaveBeenCalled();
  });
});
