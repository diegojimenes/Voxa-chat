import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VoiceBridgeContext,
  type VoiceBridgeValue,
} from '../../../shared/domain/voice-bridge';
import { AuthProvider } from '../../auth/application/auth.context';
import type { AuthApi } from '../../auth/infrastructure/auth.api';
import * as voiceContextModule from '../application/voice.context';
import { VoiceStage } from './VoiceStage';

const currentUser = {
  id: '11111111-1111-4111-8111-111111111111',
  username: 'diego',
  displayName: 'Diego Dev',
  email: 'diego@voxa.dev',
  avatarUrl: null,
  online: true,
  createdAt: '2026-12-23T12:00:00.000Z',
};

function makeParticipant(index: number, overrides?: Partial<{ screenSharing: boolean }>) {
  return {
    userId: `00000000-0000-4000-8000-00000000000${index}`,
    username: `user_${index}`,
    displayName: `Pessoa ${index}`,
    avatarUrl: null,
    muted: false,
    deafened: false,
    speaking: false,
    screenSharing: overrides?.screenSharing ?? false,
    joinedAt: '2026-12-24T00:00:00.000Z',
  };
}

function renderVoiceStage(options: {
  participantsCount: number;
  activeScreenShareUserId?: string | null;
  setStageExpanded?: (open: boolean) => void;
}) {
  const participants = Array.from({ length: options.participantsCount }, (_, idx) =>
    idx === 0
      ? {
          ...makeParticipant(1, {
            screenSharing: Boolean(options.activeScreenShareUserId === currentUser.id),
          }),
          userId: currentUser.id,
          displayName: currentUser.displayName,
        }
      : makeParticipant(idx + 1, {
          screenSharing: Boolean(
            options.activeScreenShareUserId ===
              `00000000-0000-4000-8000-00000000000${idx + 1}`,
          ),
        }),
  );

  const bridgeValue: VoiceBridgeValue = {
    enabled: true,
    activeChannelId: 'cccc1111-1111-4111-8111-111111111111',
    activeChannelName: 'Sala Geral',
    roomState: {
      channelId: 'cccc1111-1111-4111-8111-111111111111',
      maxParticipants: 10,
      activeScreenShareUserId: options.activeScreenShareUserId ?? null,
      participants,
    },
    occupancyByChannel: {},
    joiningChannelId: null,
    muted: false,
    deafened: false,
    screenSharing: false,
    stageExpanded: true,
    error: null,
    joinChannel: vi.fn(),
    leaveChannel: vi.fn(),
    toggleMute: vi.fn(),
    toggleDeafen: vi.fn(),
    startScreenShare: vi.fn(),
    stopScreenShare: vi.fn(),
    toggleStageExpanded: vi.fn(),
    setStageExpanded: options.setStageExpanded ?? vi.fn(),
    clearError: vi.fn(),
  };

  vi.spyOn(voiceContextModule, 'useVoiceInternal').mockReturnValue({
    remoteAudioStreams: {},
    localScreenStream: null,
    remoteScreenStream: null,
    remoteScreenOwnerId: options.activeScreenShareUserId ?? null,
    peerStatuses: {},
    notice: null,
    clearNotice: vi.fn(),
  });

  return render(
    <AuthProvider api={{} as AuthApi} initialUser={currentUser} initialToken="jwt">
      <VoiceBridgeContext.Provider value={bridgeValue}>
        <VoiceStage />
      </VoiceBridgeContext.Provider>
    </AuthProvider>,
  );
}

describe('VoiceStage (Onda 18)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('renderiza modo solo centralizado com dica e recolhe ao pressionar Escape', async () => {
    const user = userEvent.setup();
    const setStageExpanded = vi.fn();
    const { container } = renderVoiceStage({
      participantsCount: 1,
      setStageExpanded,
    });

    expect(
      screen.getByRole('region', { name: /palco da sala de voz/i }),
    ).toBeInTheDocument();
    expect(container.querySelector('.voxa-voice-grid--solo')).toBeInTheDocument();
    expect(
      screen.getByText(/você está na sala\. convide alguém ou compartilhe sua tela\./i),
    ).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(setStageExpanded).toHaveBeenCalledWith(false);
  });

  it('usa grade few (2-4) e many (5+) sem tela compartilhada', () => {
    const few = renderVoiceStage({ participantsCount: 3 });
    expect(few.container.querySelector('.voxa-voice-grid--few')).toBeInTheDocument();
    few.unmount();

    const many = renderVoiceStage({ participantsCount: 6 });
    expect(many.container.querySelector('.voxa-voice-grid--many')).toBeInTheDocument();
  });

  it('exibe faixa horizontal de participantes e botão Tela cheia quando há transmissão ativa', () => {
    const { container } = renderVoiceStage({
      participantsCount: 2,
      activeScreenShareUserId: currentUser.id,
    });

    expect(container.querySelector('.voxa-voice-grid--strip')).toBeInTheDocument();
    const fullscreenBtn = screen.getByRole('button', { name: /tela cheia/i });
    expect(fullscreenBtn).toHaveClass('voxa-voice-screen-box__fullscreen-btn');
  });
});
