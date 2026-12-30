import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VOICE_WS_EVENTS } from '@voxa/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import type { SocketClient } from '../../../shared/infrastructure/realtime/socket-client';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import { VoiceProvider } from '../application/voice.context';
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
  const offCalls: string[] = [];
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
        offCalls.push(event);
        set?.delete(fn);
      };
    }),
    off: vi.fn((event: string, fn: (payload: unknown) => void) => {
      offCalls.push(event);
      listeners.get(event)?.delete(fn);
    }),
    emitWithAck,
  } as unknown as SocketClient;

  const emitServer = (event: string, payload: unknown) => {
    for (const fn of listeners.get(event) ?? []) {
      fn(payload);
    }
  };

  return { socket, emitWithAck, offCalls, listeners, emitServer };
}

function JoinTrigger() {
  const { joinChannel, enabled } = useVoiceBridge();
  return (
    <button
      type="button"
      onClick={() => {
        void joinChannel(CH_ID, 'Sala Geral');
      }}
    >
      Entrar Sala {enabled ? 'ativo' : 'inativo'}
    </button>
  );
}

describe('VoiceProvider + VoiceDock (VoiceStatusBar) + VoiceStage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows friendly error on VOICE_ROOM_FULL and stops acquired microphone tracks', async () => {
    const user = userEvent.setup();
    const micTrack = new MockTrack('audio');
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(new MockMediaStream([micTrack])),
      },
    });

    const { socket, emitWithAck } = createMockSocket();
    emitWithAck.mockResolvedValue({
      ok: false,
      error: { code: 'VOICE_ROOM_FULL', message: 'Sala cheia' },
    });

    render(
      <AuthProvider api={{} as AuthApi} initialUser={SAMPLE_USER} initialToken="tok">
        <VoiceProvider socket={socket}>
          <JoinTrigger />
          <VoiceStatusBar />
        </VoiceProvider>
      </AuthProvider>,
    );

    // Dock does not render before connecting
    expect(screen.queryByLabelText(/ilha de voz conectada/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /entrar sala ativo/i }));

    expect(
      await screen.findByText(/sala cheia \(limite de 10 participantes\)/i),
    ).toBeInTheDocument();
    expect(micTrack.stop).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText(/ilha de voz conectada/i)).not.toBeInTheDocument();
  });

  it('starts VoiceStage collapsed for audio-only, toggles manually, auto-expands on screen share, uses Silenciar áudio and cleans up on unmount', async () => {
    const user = userEvent.setup();
    const micTrack = new MockTrack('audio');
    const rejectedScreenTrack = new MockTrack('video');
    const acceptedScreenTrack = new MockTrack('video');
    const callOrder: string[] = [];

    const getDisplayMedia = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('cancelled'), { name: 'NotAllowedError' }),
      )
      .mockResolvedValueOnce(new MockMediaStream([rejectedScreenTrack]))
      .mockImplementationOnce(async () => {
        callOrder.push('getDisplayMedia');
        return new MockMediaStream([acceptedScreenTrack]);
      });

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(new MockMediaStream([micTrack])),
        getDisplayMedia,
      },
    });

    let screenStartAttempts = 0;
    const { socket, emitWithAck, offCalls, emitServer } = createMockSocket();
    emitWithAck.mockImplementation(async (event: string) => {
      callOrder.push(event);
      if (event === VOICE_WS_EVENTS.JOIN) {
        return {
          ok: true,
          data: {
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
                  joinedAt: '2026-12-23T12:00:00.000Z',
                },
              ],
            },
            iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
          },
        };
      }
      if (event === VOICE_WS_EVENTS.SCREEN_START) {
        screenStartAttempts += 1;
        if (screenStartAttempts === 1) {
          return {
            ok: false,
            error: {
              code: 'SCREEN_SHARE_ALREADY_ACTIVE',
              message: 'Ja existe tela ativa.',
            },
          };
        }
      }
      return { ok: true, data: undefined };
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

    // Join room -> VoiceDock appears, VoiceStage starts collapsed
    await user.click(screen.getByRole('button', { name: /entrar sala ativo/i }));
    expect(await screen.findByLabelText(/ilha de voz conectada/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/palco da sala de voz/i)).not.toBeInTheDocument();

    // Expand and collapse VoiceStage manually
    await user.click(screen.getByRole('button', { name: /expandir palco de voz/i }));
    expect(screen.getByLabelText(/palco da sala de voz/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^recolher palco$/i }));
    expect(screen.queryByLabelText(/palco da sala de voz/i)).not.toBeInTheDocument();

    // 1st click: user cancels picker (NotAllowedError) -> must NOT emit voice:screen:start
    await user.click(screen.getByRole('button', { name: /compartilhar tela/i }));
    expect(emitWithAck).not.toHaveBeenCalledWith(
      VOICE_WS_EVENTS.SCREEN_START,
      expect.anything(),
    );

    // 2nd click: server rejects SCREEN_SHARE_ALREADY_ACTIVE -> local track stopped immediately
    await user.click(screen.getByRole('button', { name: /compartilhar tela/i }));
    expect(
      await screen.findByText(/outro participante já está compartilhando a tela/i),
    ).toBeInTheDocument();
    expect(rejectedScreenTrack.stop).toHaveBeenCalledTimes(1);

    // 3rd click: succeeds, getDisplayMedia called BEFORE voice:screen:start AND VoiceStage auto-expands!
    await user.click(screen.getByRole('button', { name: /compartilhar tela/i }));
    expect(
      await screen.findByRole('button', { name: /parar transmissão de tela/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/palco da sala de voz/i)).toBeInTheDocument();

    const displayIdx = callOrder.lastIndexOf('getDisplayMedia');
    const startIdx = callOrder.lastIndexOf(VOICE_WS_EVENTS.SCREEN_START);
    expect(displayIdx).toBeGreaterThan(-1);
    expect(startIdx).toBeGreaterThan(displayIdx);

    // Browser native "Stop sharing" fires track.onended -> emits voice:screen:stop
    await act(async () => {
      acceptedScreenTrack.onended?.();
    });
    await waitFor(() => {
      expect(emitWithAck).toHaveBeenCalledWith(VOICE_WS_EVENTS.SCREEN_STOP, {
        channelId: CH_ID,
      });
    });

    // Collapse stage, then remote peer starts screen share -> stage auto-expands again!
    await user.click(screen.getByRole('button', { name: /^recolher palco$/i }));
    expect(screen.queryByLabelText(/palco da sala de voz/i)).not.toBeInTheDocument();
    act(() => {
      emitServer(VOICE_WS_EVENTS.SCREEN_STARTED, {
        channelId: CH_ID,
        userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      });
    });
    expect(screen.getByLabelText(/palco da sala de voz/i)).toBeInTheDocument();

    // "Silenciar áudio" (deafen) also mutes microphone and swaps label to "Reativar áudio"
    await user.click(screen.getByRole('button', { name: /silenciar áudio/i }));
    expect(micTrack.enabled).toBe(false);
    expect(
      screen.getByRole('button', { name: /reativar áudio/i }),
    ).toBeInTheDocument();

    // Unmount runs complete cleanup: stops tracks and removes all socket listeners
    unmount();
    expect(micTrack.stop).toHaveBeenCalled();
    expect(acceptedScreenTrack.stop).toHaveBeenCalled();
    expect(offCalls.length).toBeGreaterThanOrEqual(8);
  });

  it('toggles microphone mute with Ctrl+Shift+M and Cmd+Shift+M, ignores editable fields, shows tooltip and cleans up on leave', async () => {
    const user = userEvent.setup();
    const micTrack = new MockTrack('audio');
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue(new MockMediaStream([micTrack])),
      },
    });

    const { socket, emitWithAck } = createMockSocket();
    emitWithAck.mockImplementation(async (event: string) => {
      if (event === VOICE_WS_EVENTS.JOIN) {
        return {
          ok: true,
          data: {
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
                  joinedAt: '2026-12-30T16:00:00.000Z',
                },
              ],
            },
            iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
          },
        };
      }
      return { ok: true, data: {} };
    });

    render(
      <AuthProvider api={{} as AuthApi} initialUser={SAMPLE_USER} initialToken="tok">
        <VoiceProvider socket={socket}>
          <JoinTrigger />
          <input aria-label="Campo de mensagem" />
          <textarea aria-label="Área de texto" />
          <div aria-label="Editor rico" contentEditable="true" tabIndex={0} />
          <VoiceStatusBar />
        </VoiceProvider>
      </AuthProvider>,
    );

    await user.click(screen.getByRole('button', { name: /entrar sala/i }));

    const muteBtn = await screen.findByRole('button', { name: /silenciar microfone/i });
    expect(muteBtn).toHaveAttribute('title', 'Silenciar microfone (Ctrl+Shift+M)');
    expect(micTrack.enabled).toBe(true);

    // Ctrl+Shift+M outside editable field -> mutes mic
    fireEvent.keyDown(window, { key: 'M', ctrlKey: true, shiftKey: true });
    const unmuteBtn = await screen.findByRole('button', { name: /ativar microfone/i });
    expect(unmuteBtn).toHaveAttribute('title', 'Ativar microfone (Ctrl+Shift+M)');
    expect(micTrack.enabled).toBe(false);

    // Cmd+Shift+M (macOS) outside editable field -> unmutes mic
    fireEvent.keyDown(window, { key: 'm', metaKey: true, shiftKey: true });
    expect(
      await screen.findByRole('button', { name: /silenciar microfone/i }),
    ).toBeInTheDocument();
    expect(micTrack.enabled).toBe(true);

    // Ignored when focus is in <input>, <textarea> or contenteditable
    const input = screen.getByLabelText(/campo de mensagem/i);
    input.focus();
    fireEvent.keyDown(input, { key: 'M', ctrlKey: true, shiftKey: true });
    expect(micTrack.enabled).toBe(true);

    const textarea = screen.getByLabelText(/área de texto/i);
    textarea.focus();
    fireEvent.keyDown(textarea, { key: 'M', ctrlKey: true, shiftKey: true });
    expect(micTrack.enabled).toBe(true);

    const editable = screen.getByLabelText(/editor rico/i);
    editable.focus();
    fireEvent.keyDown(editable, { key: 'M', ctrlKey: true, shiftKey: true });
    expect(micTrack.enabled).toBe(true);

    // Leave room -> listener cleaned up (no further voice:media:state calls on shortcut)
    emitWithAck.mockClear();
    await user.click(screen.getByRole('button', { name: /sair da sala de voz/i }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /silenciar microfone/i })).not.toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'M', ctrlKey: true, shiftKey: true });
    expect(emitWithAck).not.toHaveBeenCalledWith(
      VOICE_WS_EVENTS.STATE_UPDATE,
      expect.anything(),
    );
  });
});
