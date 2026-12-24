import {
  Button,
  IconAlertCircle,
  IconAudioLines,
  IconX,
} from '../../../shared/ui';
import { useSoundpadOptional } from '../application/soundpad.context';
import './soundpad.css';

export function SoundpadActivityAlerts() {
  const soundpad = useSoundpadOptional();
  if (!soundpad) return null;

  const {
    activityAlert,
    autoplayBlocked,
    unlockAutoplay,
    dismissAutoplayBlocked,
  } = soundpad;

  if (!activityAlert && !autoplayBlocked) {
    return null;
  }

  return (
    <>
      {activityAlert ? (
        <div
          className="voxa-soundpad-activity-pill voxa-glass-floating"
          role="status"
          aria-live="polite"
        >
          <span className="voxa-soundpad-activity-pill__emoji" aria-hidden="true">
            {activityAlert.sound.emoji || '🔊'}
          </span>
          <span className="voxa-soundpad-activity-pill__text">
            <strong>{activityAlert.triggeredBy.displayName}</strong> tocou{' '}
            <strong>{activityAlert.sound.label}</strong>
          </span>
          <IconAudioLines
            size={14}
            className="voxa-soundpad-activity-pill__wave"
          />
        </div>
      ) : null}

      {autoplayBlocked ? (
        <div
          className="voxa-voice-notice voxa-soundpad-autoplay-notice"
          role="status"
          aria-live="polite"
        >
          <span className="voxa-soundpad-autoplay-notice__text">
            <IconAlertCircle
              size={16}
              className="voxa-soundpad-autoplay-notice__icon"
            />
            <span>O navegador bloqueou o som do Soundpad.</span>
          </span>
          <div className="voxa-soundpad-autoplay-notice__actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void unlockAutoplay();
              }}
            >
              Ativar som do Soundpad
            </Button>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              onClick={dismissAutoplayBlocked}
              aria-label="Dispensar aviso do Soundpad"
            >
              <IconX size={15} />
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
