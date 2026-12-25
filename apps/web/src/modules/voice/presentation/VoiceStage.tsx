import { useEffect, useRef } from 'react';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import {
  Avatar,
  Badge,
  Button,
  IconAlertCircle,
  IconAudioLines,
  IconChevronUp,
  IconHeadphoneOff,
  IconMaximize2,
  IconMicOff,
  IconMonitorUp,
  IconVolume2,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { MusicPanel } from '../../music/presentation/MusicPanel';
import { useVoiceInternal } from '../application/voice.context';
import { NoiseSuppressionStagePill } from './NoiseSuppressionControl';
import './voice.css';

export function VoiceStage() {
  const { user } = useAuth();
  const {
    activeChannelId,
    activeChannelName,
    roomState,
    stageExpanded = false,
    setStageExpanded,
  } = useVoiceBridge();
  const {
    localScreenStream,
    remoteScreenStream,
    remoteScreenOwnerId,
    peerStatuses,
    remoteAudioVolumes = {},
    setRemoteAudioVolume = () => {},
  } = useVoiceInternal();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeStream = localScreenStream ?? remoteScreenStream;

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (videoEl.srcObject !== activeStream) {
      videoEl.srcObject = activeStream;
    }
    if (activeStream && typeof videoEl.play === 'function') {
      const promise = videoEl.play();
      if (promise && typeof promise.catch === 'function') {
        void promise.catch(() => {});
      }
    }
  }, [activeStream, stageExpanded]);

  useEffect(() => {
    if (!activeChannelId || !roomState || !stageExpanded) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) {
        return;
      }
      event.preventDefault();
      setStageExpanded?.(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeChannelId, roomState, stageExpanded, setStageExpanded]);

  if (!activeChannelId || !roomState || !stageExpanded) {
    return null;
  }

  const sharerId =
    roomState.activeScreenShareUserId ??
    (localScreenStream ? user?.id ?? null : remoteScreenOwnerId);
  const sharer = sharerId
    ? roomState.participants.find((p) => p.userId === sharerId) ?? null
    : null;
  const hasScreen = Boolean(sharer);
  const participantCount = roomState.participants.length;
  const gridVariant = hasScreen
    ? 'strip'
    : participantCount <= 1
      ? 'solo'
      : participantCount <= 4
        ? 'few'
        : 'many';

  const handleFullscreen = () => {
    const el = videoRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  };

  const renderParticipantsGrid = () => (
    <div
      className={`voxa-voice-grid voxa-voice-grid--${gridVariant}`.trim()}
      data-count={participantCount}
    >
      {roomState.participants.map((participant) => {
        const peerStatus =
          participant.userId !== user?.id
            ? peerStatuses[participant.userId]
            : undefined;
        return (
          <div
            key={participant.userId}
            className={`voxa-voice-tile ${
              hasScreen ? 'voxa-voice-tile--strip' : ''
            } ${participant.speaking ? 'voxa-voice-tile--speaking' : ''}`.trim()}
          >
            <div className="voxa-voice-tile__avatar-ring">
              <Avatar
                displayName={participant.displayName}
                avatarUrl={participant.avatarUrl}
                size={hasScreen ? 32 : gridVariant === 'solo' ? 64 : 48}
                online={true}
              />
            </div>
            <div className="voxa-voice-tile__meta">
              <span className="voxa-voice-tile__name">
                {participant.displayName}
                {participant.userId === user?.id ? ' (você)' : ''}
              </span>
              <div className="voxa-voice-tile__badges">
                {participant.screenSharing ? (
                  <Badge tone="danger">
                    <IconMonitorUp size={12} />
                    AO VIVO
                  </Badge>
                ) : null}
                {participant.deafened ? (
                  <Badge tone="neutral">
                    <IconHeadphoneOff size={12} />
                    Áudio silenciado
                  </Badge>
                ) : participant.muted ? (
                  <Badge tone="neutral">
                    <IconMicOff size={12} />
                    Mutado
                  </Badge>
                ) : null}
              </div>
              {peerStatus === 'failed' ? (
                <span className="voxa-voice-tile__warning">
                  <IconAlertCircle size={13} />
                  Falha de áudio com este participante (rede restritiva)
                </span>
              ) : null}
              {participant.userId !== user?.id ? (
                <label className="voxa-voice-tile__volume" title={`Volume de ${participant.displayName}`}>
                  <IconVolume2 size={13} aria-hidden="true" />
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={remoteAudioVolumes[participant.userId] ?? 1}
                    onChange={(event) => setRemoteAudioVolume(participant.userId, Number(event.target.value))}
                    aria-label={`Volume de ${participant.displayName}`}
                  />
                  <span>{Math.round((remoteAudioVolumes[participant.userId] ?? 1) * 100)}%</span>
                </label>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      className="voxa-voice-stage"
      aria-label="Palco da sala de voz"
    >
      <header className="voxa-voice-stage__header">
        <h2 className="voxa-voice-stage__heading">
          <IconAudioLines size={18} className="voxa-voice-stage__heading-icon" />
          <span className="voxa-voice-stage__title">
            {activeChannelName ?? 'Sala de Voz'}
          </span>
          <Badge tone="accent">
            {roomState.participants.length}/{roomState.maxParticipants}
          </Badge>
          {sharer ? (
            <Badge tone="danger">
              <span className="voxa-live-dot" aria-hidden="true" />
              AO VIVO
            </Badge>
          ) : null}
        </h2>

        <div className="voxa-voice-stage__header-actions">
          <NoiseSuppressionStagePill />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setStageExpanded?.(false)}
            aria-label="Recolher palco"
          >
            <IconChevronUp size={15} />
            <span>Recolher</span>
          </Button>
        </div>
      </header>

      <div className="voxa-voice-stage__content">
        <div
          className={`voxa-voice-stage__main ${
            hasScreen
              ? 'voxa-voice-stage__main--has-screen'
              : 'voxa-voice-stage__main--no-screen'
          }`.trim()}
        >
          {sharer ? (
            <>
              <div className="voxa-voice-screen-box">
                <div className="voxa-voice-screen-box__topbar">
                  <div className="voxa-voice-screen-box__topbar-left">
                    <Badge tone="danger">
                      <span className="voxa-live-dot" aria-hidden="true" />
                      AO VIVO
                    </Badge>
                    <span className="voxa-voice-screen-box__sharer">
                      Tela de <strong>{sharer.displayName}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="voxa-voice-screen-box__fullscreen-btn"
                    onClick={handleFullscreen}
                  >
                    <IconMaximize2 size={14} />
                    <span>Tela cheia</span>
                  </button>
                </div>
                {activeStream ? (
                  <video
                    ref={videoRef}
                    className="voxa-voice-screen-box__video"
                    autoPlay
                    playsInline
                    muted
                  />
                ) : (
                  <div className="voxa-voice-screen-box__connecting">
                    Conectando transmissão de tela de {sharer.displayName}...
                  </div>
                )}
              </div>

              {renderParticipantsGrid()}
            </>
          ) : (
            <div className="voxa-voice-stage__arena">
              {renderParticipantsGrid()}
              {participantCount <= 1 ? (
                <p className="voxa-voice-stage__solo-hint">
                  Você está na sala. Convide alguém ou compartilhe sua tela.
                </p>
              ) : null}
            </div>
          )}
        </div>

        <div className="voxa-voice-stage__music">
          <MusicPanel />
        </div>
      </div>
    </section>
  );
}
