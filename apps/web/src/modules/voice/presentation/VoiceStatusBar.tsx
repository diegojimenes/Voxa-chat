import { useCallback, useEffect, useRef, useState } from 'react';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import {
  Badge,
  Button,
  ErrorBanner,
  IconChevronDown,
  IconChevronUp,
  IconHeadphoneOff,
  IconHeadphones,
  IconMic,
  IconMicOff,
  IconMonitorOff,
  IconMonitorUp,
  IconAudioLines,
  IconPhoneOff,
  IconX,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { MusicMiniPlayer } from '../../music/presentation/MusicMiniPlayer';
import {
  SoundpadActivityAlerts,
  SoundpadDockControl,
  SoundpadPopover,
} from '../../soundpad';
import { useVoiceInternal } from '../application/voice.context';
import {
  NoiseSuppressionControl,
  NoiseSuppressionPopover,
} from './NoiseSuppressionControl';
import './voice.css';

function RemoteAudioPlayer({
  stream,
  muted,
  volume,
  outputDeviceId,
  onAutoplayBlocked,
}: {
  stream: MediaStream;
  muted: boolean;
  volume: number;
  outputDeviceId: string;
  onAutoplayBlocked: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const onBlockedRef = useRef(onAutoplayBlocked);
  onBlockedRef.current = onAutoplayBlocked;

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = muted;
  }, [muted]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.volume = volume;
  }, [volume]);

  useEffect(() => {
    const el = audioRef.current as (HTMLAudioElement & {
      setSinkId?: (deviceId: string) => Promise<void>;
    }) | null;
    if (!el || !outputDeviceId || typeof el.setSinkId !== 'function') return;
    void el.setSinkId(outputDeviceId).catch(() => {});
  }, [outputDeviceId]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }

    const tryPlay = () => {
      if (typeof el.play !== 'function') return;
      const promise = el.play();
      if (promise && typeof promise.catch === 'function') {
        void promise.catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            onBlockedRef.current();
          }
        });
      }
    };

    tryPlay();

    const unlockOnGesture = () => {
      if (el.paused) {
        tryPlay();
      }
    };
    window.addEventListener('pointerdown', unlockOnGesture);
    window.addEventListener('keydown', unlockOnGesture);
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, [stream]);

  return <audio ref={audioRef} autoPlay playsInline muted={muted} />;
}

function isEditableElement(node: EventTarget | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (
    node.isContentEditable ||
    node.getAttribute('contenteditable') === '' ||
    node.getAttribute('contenteditable') === 'true' ||
    Boolean(node.closest('[contenteditable="true"], [contenteditable=""]'))
  ) {
    return true;
  }
  return false;
}

export function VoiceStatusBar() {
  const { user } = useAuth();
  const {
    activeChannelId,
    activeChannelName,
    roomState,
    muted,
    deafened,
    screenSharing,
    audioInputDeviceId = '',
    audioOutputDeviceId = '',
    audioInputDevices = [],
    audioOutputDevices = [],
    setAudioInputDevice = async () => {},
    setAudioOutputDevice = async () => {},
    remoteAudioVolumes = {},
    stageExpanded = false,
    error,
    leaveChannel,
    toggleMute,
    toggleDeafen,
    startScreenShare,
    stopScreenShare,
    toggleStageExpanded,
    clearError,
  } = useVoiceBridge();
  const { remoteAudioStreams, notice, clearNotice } = useVoiceInternal();
  const [voiceAutoplayBlocked, setVoiceAutoplayBlocked] = useState(false);
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const noiseTriggerRef = useRef<HTMLButtonElement | null>(null);
  const handleAutoplayBlocked = useCallback(() => {
    setVoiceAutoplayBlocked(true);
  }, []);

  useEffect(() => {
    if (!activeChannelId || Object.keys(remoteAudioStreams).length === 0) {
      setVoiceAutoplayBlocked(false);
    }
  }, [activeChannelId, remoteAudioStreams]);

  useEffect(() => {
    if (!activeChannelId) return;

    const handleMuteShortcut = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'm') return;
      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) return;

      event.preventDefault();
      toggleMute();
    };

    window.addEventListener('keydown', handleMuteShortcut);
    return () => {
      window.removeEventListener('keydown', handleMuteShortcut);
    };
  }, [activeChannelId, toggleMute]);

  const otherUserSharing = Boolean(
    roomState?.activeScreenShareUserId &&
      roomState.activeScreenShareUserId !== user?.id,
  );

  const sharerName = otherUserSharing
    ? roomState?.participants.find(
        (p) => p.userId === roomState.activeScreenShareUserId,
      )?.displayName ?? 'Outro participante'
    : null;

  const someoneSpeaking = Boolean(
    roomState?.participants.some((p) => p.speaking),
  );
  const hasActiveScreen = Boolean(
    roomState?.activeScreenShareUserId || screenSharing,
  );

  const micLabel = muted ? 'Ativar microfone' : 'Silenciar microfone';
  const audioLabel = deafened ? 'Reativar áudio' : 'Silenciar áudio';
  const screenLabel = screenSharing
    ? 'Parar transmissão de tela'
    : 'Compartilhar tela';
  const stageLabel = stageExpanded
    ? 'Recolher palco de voz'
    : 'Expandir palco de voz';

  return (
    <>
      <div
        className={`voxa-voice-alerts ${
          activeChannelId ? '' : 'voxa-voice-alerts--standalone'
        }`.trim()}
      >
        {error ? <ErrorBanner message={error} onDismiss={clearError} /> : null}
        {voiceAutoplayBlocked ? (
          <div className="voxa-voice-notice" role="status" aria-live="polite">
            <span>O navegador bloqueou o som da call. Clique em qualquer lugar para ativar.</span>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setVoiceAutoplayBlocked(false)}
            >
              Ativar som
            </Button>
          </div>
        ) : null}
        {notice ? (
          <div className="voxa-voice-notice" role="status" aria-live="polite">
            <span>{notice}</span>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={clearNotice}
              aria-label="Fechar aviso da sala de voz"
            >
              <IconX size={15} />
            </Button>
          </div>
        ) : null}
        <SoundpadActivityAlerts />
      </div>

      {activeChannelId ? (
        <section
          className={`voxa-voice-dock voxa-glass-floating ${
            someoneSpeaking ? 'voxa-voice-dock--speaking' : ''
          }`.trim()}
          aria-label="Ilha de voz conectada"
        >
          <button
            type="button"
            className="voxa-voice-dock__meta voxa-voice-dock__meta-btn"
            onClick={() => toggleStageExpanded?.()}
            aria-expanded={stageExpanded}
            aria-label={
              stageExpanded
                ? `Fechar visão da sala ${activeChannelName ?? 'Sala de Voz'}`
                : `Abrir visão da sala ${activeChannelName ?? 'Sala de Voz'}`
            }
            title={stageExpanded ? 'Fechar visão da sala' : 'Abrir visão da sala'}
          >
            <span className="voxa-voice-dock__pulse" aria-hidden="true" />
            <span className="voxa-voice-dock__title">
              {activeChannelName ?? 'Sala de Voz'}
            </span>
            <Badge tone="neutral">
              {roomState?.participants.length ?? 1}/{roomState?.maxParticipants ?? 10}
            </Badge>
            {hasActiveScreen ? (
              <Badge tone="danger">
                <span className="voxa-live-dot" aria-hidden="true" />
                AO VIVO
              </Badge>
            ) : null}
          </button>

          <span className="voxa-voice-dock__divider" aria-hidden="true" />

          <MusicMiniPlayer />

          <SoundpadDockControl />

          <span className="voxa-voice-dock__divider voxa-voice-dock__divider--music" aria-hidden="true" />

          <div className="voxa-voice-dock__controls">
            <button
              type="button"
              className={`voxa-dock-btn ${muted ? 'voxa-dock-btn--active-danger' : ''}`.trim()}
              onClick={toggleMute}
              aria-pressed={muted}
              aria-label={micLabel}
              title={`${micLabel} (Ctrl+Shift+M)`}
            >
              {muted ? <IconMicOff size={17} /> : <IconMic size={17} />}
            </button>

            <NoiseSuppressionControl triggerRef={noiseTriggerRef} />

            <button
              type="button"
              className={`voxa-dock-btn ${audioSettingsOpen ? 'voxa-dock-btn--active-accent' : ''}`.trim()}
              onClick={() => setAudioSettingsOpen((open) => !open)}
              aria-expanded={audioSettingsOpen}
              aria-controls="voxa-audio-device-popover"
              aria-label="Configurar dispositivos de áudio"
              title="Dispositivos de áudio"
            >
              <IconAudioLines size={17} />
            </button>

            <button
              type="button"
              className={`voxa-dock-btn ${deafened ? 'voxa-dock-btn--active-danger' : ''}`.trim()}
              onClick={toggleDeafen}
              aria-pressed={deafened}
              aria-label={audioLabel}
              title={audioLabel}
            >
              {deafened ? <IconHeadphoneOff size={17} /> : <IconHeadphones size={17} />}
            </button>

            <button
              type="button"
              className={`voxa-dock-btn ${screenSharing ? 'voxa-dock-btn--active-danger' : ''}`.trim()}
              disabled={!screenSharing && otherUserSharing}
              aria-pressed={screenSharing}
              aria-label={screenLabel}
              title={
                !screenSharing && sharerName
                  ? `${sharerName} já está compartilhando a tela`
                  : screenLabel
              }
              onClick={() => {
                if (screenSharing) {
                  void stopScreenShare();
                } else {
                  void startScreenShare();
                }
              }}
            >
              {screenSharing ? <IconMonitorOff size={17} /> : <IconMonitorUp size={17} />}
            </button>

            <button
              type="button"
              className={`voxa-dock-btn ${stageExpanded ? 'voxa-dock-btn--active-accent' : ''}`.trim()}
              onClick={() => toggleStageExpanded?.()}
              aria-expanded={stageExpanded}
              aria-label={stageLabel}
              title={stageLabel}
            >
              {stageExpanded ? <IconChevronDown size={17} /> : <IconChevronUp size={17} />}
            </button>

            <button
              type="button"
              className="voxa-dock-btn voxa-dock-btn--leave"
              onClick={() => {
                void leaveChannel();
              }}
              aria-label="Sair da sala de voz"
              title="Sair da sala de voz"
            >
              <IconPhoneOff size={17} />
            </button>
          </div>
        </section>
      ) : null}

      <SoundpadPopover />
      <NoiseSuppressionPopover triggerRef={noiseTriggerRef} />

      {audioSettingsOpen ? (
        <div id="voxa-audio-device-popover" className="voxa-audio-device-popover voxa-glass-floating" role="dialog" aria-label="Dispositivos de áudio">
          <strong>Dispositivos de áudio</strong>
          <label>
            <span>Entrada</span>
            <select value={audioInputDeviceId} onChange={(event) => void setAudioInputDevice(event.target.value)}>
              <option value="">Padrão do sistema</option>
              {audioInputDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
            </select>
          </label>
          <label>
            <span>Saída</span>
            <select value={audioOutputDeviceId} onChange={(event) => void setAudioOutputDevice(event.target.value)}>
              <option value="">Padrão do sistema</option>
              {audioOutputDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
            </select>
          </label>
          {audioOutputDevices.length > 0 && typeof HTMLMediaElement !== 'undefined' && !('setSinkId' in HTMLMediaElement.prototype) ? (
            <small>Este navegador não permite escolher a saída de áudio.</small>
          ) : null}
        </div>
      ) : null}

      <div
        style={{
          position: 'fixed',
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
        }}
        aria-hidden="true"
      >
        {Object.entries(remoteAudioStreams).map(([peerId, stream]) => (
          <RemoteAudioPlayer
            key={peerId}
            stream={stream}
            muted={deafened || (remoteAudioVolumes[peerId] ?? 1) === 0}
            volume={remoteAudioVolumes[peerId] ?? 1}
            outputDeviceId={audioOutputDeviceId}
            onAutoplayBlocked={handleAutoplayBlocked}
          />
        ))}
      </div>
    </>
  );
}

export { VoiceStatusBar as VoiceDock };
