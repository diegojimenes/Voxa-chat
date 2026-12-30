import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  SOUNDPAD_WS_EVENTS,
  type SoundpadListResponseDto,
  type SoundpadPlayedEvent,
  type SoundpadSoundDto,
} from '@voxa/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import { VoiceProvider } from '../../voice/application/voice.context';
import { VoiceStatusBar } from '../../voice/presentation/VoiceStatusBar';
import { SoundpadProvider } from '../application/soundpad.context';
import {
  SOUNDPAD_MUTED_STORAGE_KEY,
  SOUNDPAD_VOLUME_STORAGE_KEY,
} from '../domain/soundpad-storage';
import type { SoundpadApi } from '../infrastructure/soundpad.api';

const CH_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SAMPLE_USER = {
  id: USER_ID,
  username: 'diego_dev',
  displayName: 'Diego Dev',
  email: 'diego@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

const OFFICIAL_SOUND: SoundpadSoundDto = {
  id: '00000000-0000-4000-8000-000000000201',
  label: 'Airhorn',
  emoji: '📣',
  mimeType: 'audio/wav',
  sizeBytes: 12000,
  durationMs: 950,
  audioUrl: '/api/v1/soundpad/assets/voxa-airhorn.wav',
  ownerId: null,
  isOfficial: true,
  createdAt: '2026-12-24T00:00:00.000Z',
};

const PERSONAL_SOUND: SoundpadSoundDto = {
  id: '22222222-2222-4222-8222-222222222222',
  label: 'Meu Som',
  emoji: '🔥',
  mimeType: 'audio/wav',
  sizeBytes: 8000,
  durationMs: 1500,
  audioUrl: '/api/v1/soundpad/sounds/22222222-2222-4222-8222-222222222222/audio?token=abc',
  ownerId: USER_ID,
  isOfficial: false,
  createdAt: '2026-12-24T01:00:00.000Z',
};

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

  const emitServer = (event: string, payload: unknown) => {
    for (const fn of listeners.get(event) ?? []) {
      fn(payload);
    }
  };

  return { socket, emitWithAck, emitServer };
}

function JoinTrigger() {
  const { joinChannel } = useVoiceBridge();
  return (
    <button
      type="button"
      onClick={() => {
        void joinChannel(CH_ID, 'Sala Geral');
      }}
    >
      Entrar Sala
    </button>
  );
}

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

describe('SoundpadModule (Onda 15B)', () => {
  let audioInstances: Array<{
    src: string;
    volume: number;
    muted: boolean;
    preload: string;
    currentTime: number;
    onended: (() => void) | null;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    load: ReturnType<typeof vi.fn>;
    removeAttribute: ReturnType<typeof vi.fn>;
  }>;

  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
    audioInstances = [];

    const FakeAudio = vi.fn().mockImplementation(() => {
      const instance = {
        src: '',
        volume: 1,
        muted: false,
        preload: 'auto',
        currentTime: 0,
        onended: null as (() => void) | null,
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        load: vi.fn(),
        removeAttribute: vi.fn(function (this: { src: string }, attr: string) {
          if (attr === 'src') this.src = '';
        }),
      };
      audioInstances.push(instance);
      return instance;
    });
    vi.stubGlobal('Audio', FakeAudio);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function setupTestEnv(options?: {
    listResponse?: SoundpadListResponseDto;
    rtcSpy?: ReturnType<typeof vi.fn>;
  }) {
    const rtcSpy = options?.rtcSpy ?? vi.fn();
    vi.stubGlobal('RTCPeerConnection', rtcSpy);

    const micTrack = new MockTrack('audio');
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(new MockMediaStream([micTrack])),
      },
    });

    const { socket, emitWithAck, emitServer } = createMockSocket();
    emitWithAck.mockImplementation(async (event: string) => {
      if (event === 'voice:join') {
        return {
          ok: true,
          data: {
            room: {
              channelId: CH_ID,
              maxParticipants: 10,
              activeScreenShareUserId: null,
              participants: [
                {
                  userId: USER_ID,
                  displayName: 'Diego Dev',
                  avatarUrl: null,
                  muted: false,
                  deafened: false,
                  screenSharing: false,
                  speaking: false,
                },
              ],
            },
          },
        };
      }
      if (event === SOUNDPAD_WS_EVENTS.PLAY) {
        return {
          ok: true,
          data: {
            playbackId: '33333333-3333-4333-8333-333333333333',
            cooldownMs: 1800,
          },
        };
      }
      return { ok: true, data: {} };
    });

    const listSounds = vi.fn().mockResolvedValue(
      options?.listResponse ?? {
        items: [PERSONAL_SOUND, OFFICIAL_SOUND],
        officialCount: 1,
        personalCount: 1,
        maxPersonalSounds: 32,
        cooldownMs: 1800,
      },
    );
    const uploadSound = vi.fn().mockResolvedValue({
      sound: {
        ...PERSONAL_SOUND,
        id: '44444444-4444-4444-8444-444444444444',
        label: 'Novo Efeito',
        emoji: '🎉',
      },
    });
    const deleteSound = vi.fn().mockResolvedValue(undefined);

    const api = {
      listSounds,
      uploadSound,
      deleteSound,
    } as unknown as SoundpadApi;

    render(
      <AuthProvider api={{} as AuthApi} initialUser={SAMPLE_USER} initialToken="tok">
        <VoiceProvider socket={socket}>
          <SoundpadProvider api={api} socket={socket}>
            <JoinTrigger />
            <VoiceStatusBar />
          </SoundpadProvider>
        </VoiceProvider>
      </AuthProvider>,
    );

    return { socket, emitWithAck, emitServer, api, listSounds, uploadSound, deleteSound, rtcSpy };
  }

  it('abre e fecha o SoundpadPopover com Esc devolvendo foco, filtra sons e dispara soundpad:play com cooldown sem criar RTCPeerConnection', async () => {
    const user = userEvent.setup();
    const { emitWithAck, rtcSpy } = setupTestEnv();

    await user.click(screen.getByRole('button', { name: /entrar sala/i }));

    const trigger = await screen.findByRole('button', { name: /abrir soundpad/i });
    expect(trigger).toHaveAttribute('aria-pressed', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-pressed', 'true');

    const dialog = await screen.findByRole('dialog', {
      name: /soundpad da sala de voz/i,
    });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Meu Som')).toBeInTheDocument();
    expect(screen.getByText('Airhorn')).toBeInTheDocument();

    // Controles de mudo e pads expõem aria-label e aria-pressed
    const muteBtn = screen.getByRole('button', { name: /silenciar soundpad/i });
    expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
    const airhornBtn = screen.getByRole('button', { name: /tocar airhorn/i });
    expect(airhornBtn).toHaveAttribute('aria-pressed', 'false');

    // Filtra por texto e limpa filtro
    const searchInput = screen.getByLabelText('Filtrar sons');
    await user.type(searchInput, 'inexistente');
    expect(screen.getByText(/nenhum som encontrado/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /limpar filtro/i }));
    expect(screen.getByText('Airhorn')).toBeInTheDocument();

    // Clica no pad oficial para disparar via WS
    await user.click(screen.getByRole('button', { name: /tocar airhorn/i }));
    expect(emitWithAck).toHaveBeenCalledWith(SOUNDPAD_WS_EVENTS.PLAY, {
      channelId: CH_ID,
      soundId: OFFICIAL_SOUND.id,
    });

    // Cooldown visual ativo impede segundo clique imediato
    expect(
      await screen.findByText(/aguarde \ds para tocar outro som/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tocar meu som/i })).toBeDisabled();

    // Esc fecha e devolve foco para o gatilho
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: /soundpad da sala de voz/i }),
    ).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Soundpad não cria RTCPeerConnection
    expect(rtcSpy).not.toHaveBeenCalled();
  });

  it('reproduz áudio com cut-off ao receber soundpad:played, exibe pill de atividade e para ao sair da sala', async () => {
    const user = userEvent.setup();
    const { emitServer } = setupTestEnv();

    await user.click(screen.getByRole('button', { name: /entrar sala/i }));
    await screen.findByRole('button', { name: /abrir soundpad/i });

    const playedEvent1: SoundpadPlayedEvent = {
      playbackId: '55555555-5555-4555-8555-555555555555',
      channelId: CH_ID,
      sound: OFFICIAL_SOUND,
      triggeredBy: { id: USER_ID, displayName: 'Diego Dev' },
      triggeredAtMs: Date.now(),
    };

    act(() => {
      emitServer(SOUNDPAD_WS_EVENTS.PLAYED, playedEvent1);
    });

    expect(await screen.findByText(/diego dev/i)).toBeInTheDocument();
    expect(screen.getByText(/airhorn/i)).toBeInTheDocument();
    expect(audioInstances.length).toBe(1);
    expect(audioInstances[0]?.src).toBe(`http://localhost:3101${OFFICIAL_SOUND.audioUrl}`);
    expect(audioInstances[0]?.play).toHaveBeenCalledTimes(1);

    // Novo disparo corta o som anterior
    const playedEvent2: SoundpadPlayedEvent = {
      playbackId: '66666666-6666-4666-8666-666666666666',
      channelId: CH_ID,
      sound: PERSONAL_SOUND,
      triggeredBy: { id: USER_ID, displayName: 'Ana' },
      triggeredAtMs: Date.now(),
    };

    act(() => {
      emitServer(SOUNDPAD_WS_EVENTS.PLAYED, playedEvent2);
    });

    expect(audioInstances[0]?.pause).toHaveBeenCalled();
    expect(audioInstances[0]?.src).toBe(`http://localhost:3101${PERSONAL_SOUND.audioUrl}`);
    expect(await screen.findByText(/ana/i)).toBeInTheDocument();

    // Sair da sala para o áudio imediatamente
    await user.click(screen.getByRole('button', { name: /sair da sala de voz/i }));
    expect(audioInstances[0]?.removeAttribute).toHaveBeenCalledWith('src');
  });

  it('respeita deafened da sala sem sobrescrever volume/mute salvos em localStorage', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SOUNDPAD_VOLUME_STORAGE_KEY, '0.65');
    window.localStorage.setItem(SOUNDPAD_MUTED_STORAGE_KEY, '0');

    const { emitServer } = setupTestEnv();
    await user.click(screen.getByRole('button', { name: /entrar sala/i }));

    // Ativa Silenciar áudio (deafened) na Ilha de Voz
    await user.click(screen.getByRole('button', { name: /silenciar áudio/i }));

    // Abre o Soundpad e verifica o aviso discreto
    await user.click(screen.getByRole('button', { name: /abrir soundpad/i }));
    expect(
      await screen.findByText(/o áudio da sala está silenciado\. seu volume do soundpad continua salvo\./i),
    ).toBeInTheDocument();

    // Recebe evento e garante que audio.muted = true mas localStorage segue intacto
    act(() => {
      emitServer(SOUNDPAD_WS_EVENTS.PLAYED, {
        playbackId: '77777777-7777-4777-8777-777777777777',
        channelId: CH_ID,
        sound: OFFICIAL_SOUND,
        triggeredBy: { id: USER_ID, displayName: 'Diego Dev' },
        triggeredAtMs: Date.now(),
      } satisfies SoundpadPlayedEvent);
    });

    expect(audioInstances[0]?.muted).toBe(true);
    expect(window.localStorage.getItem(SOUNDPAD_VOLUME_STORAGE_KEY)).toBe('0.65');
    expect(window.localStorage.getItem(SOUNDPAD_MUTED_STORAGE_KEY)).toBe('0');
  });

  it('exibe banner de autoplay bloqueado em NotAllowedError e desbloqueia ao clicar', async () => {
    const user = userEvent.setup();
    const { emitServer } = setupTestEnv();

    await user.click(screen.getByRole('button', { name: /entrar sala/i }));
    await screen.findByRole('button', { name: /abrir soundpad/i });

    // Primeiro disparo cria o Audio; forçamos NotAllowedError no play
    const origAudio = globalThis.Audio;
    vi.stubGlobal(
      'Audio',
      vi.fn().mockImplementation(() => {
        const instance = new origAudio();
        instance.play = vi
          .fn()
          .mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
          .mockResolvedValue(undefined);
        return instance;
      }),
    );

    // Re-render não necessário porque ensureAudio cria na primeira chamada:
    // Vamos disparar o evento agora
    act(() => {
      emitServer(SOUNDPAD_WS_EVENTS.PLAYED, {
        playbackId: '88888888-8888-4888-8888-888888888888',
        channelId: CH_ID,
        sound: OFFICIAL_SOUND,
        triggeredBy: { id: USER_ID, displayName: 'Diego Dev' },
        triggeredAtMs: Date.now(),
      } satisfies SoundpadPlayedEvent);
    });

    const unlockBtn = await screen.findByRole('button', {
      name: /ativar som do soundpad/i,
    });
    await user.click(unlockBtn);

    await waitFor(() => {
      expect(
        screen.queryByText(/o navegador bloqueou o som do soundpad/i),
      ).not.toBeInTheDocument();
    });
  });

  it('permite criar som próprio com prévia local (ObjectURL revogado) e excluir apenas som próprio', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:soundpad-preview');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectUrlSpy,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectUrlSpy,
      configurable: true,
      writable: true,
    });

    // Mock do <audio> usado para medir duração no formulário
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName.toLowerCase() === 'audio') {
        Object.defineProperty(el, 'duration', {
          configurable: true,
          get: () => 2.4,
        });
        Object.defineProperty(el, 'src', {
          configurable: true,
          set: () => {
            queueMicrotask(() => {
              el.onloadedmetadata?.(new Event('loadedmetadata'));
            });
          },
        });
        (el as HTMLAudioElement).load = vi.fn();
      }
      return el;
    });

    const { uploadSound, deleteSound } = setupTestEnv();

    await user.click(screen.getByRole('button', { name: /entrar sala/i }));
    await user.click(await screen.findByRole('button', { name: /abrir soundpad/i }));

    // Som oficial não tem botão excluir; som pessoal tem
    expect(screen.getByRole('button', { name: /excluir som meu som/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /excluir som airhorn/i }),
    ).not.toBeInTheDocument();

    // Fluxo "+ Novo som"
    await user.click(screen.getByRole('button', { name: /novo som/i }));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const validFile = new File([new Uint8Array(1024)], 'novo-efeito.wav', {
      type: 'audio/wav',
    });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await screen.findByRole('button', { name: /ouvir prévia/i });
    expect(createObjectUrlSpy).toHaveBeenCalled();

    const nameInput = screen.getByLabelText('Nome do som');
    await user.clear(nameInput);
    await user.type(nameInput, 'Novo Efeito');
    await user.click(screen.getByRole('button', { name: /selecionar emoji 🎉/i }));

    await user.click(screen.getByRole('button', { name: /salvar som/i }));

    await waitFor(() => {
      expect(uploadSound).toHaveBeenCalledWith({
        file: validFile,
        label: 'Novo Efeito',
        emoji: '🎉',
      });
    });
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:soundpad-preview');

    // Exclusão inline do som próprio
    await user.click(screen.getByRole('button', { name: /excluir som meu som/i }));
    expect(screen.getByText(/excluir o som ‘meu som’\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^excluir$/i }));

    await waitFor(() => {
      expect(deleteSound).toHaveBeenCalledWith(PERSONAL_SOUND.id);
    });
  });
});
