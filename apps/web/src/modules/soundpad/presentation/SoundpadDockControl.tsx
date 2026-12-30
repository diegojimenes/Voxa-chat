import { IconSoundpad } from '../../../shared/ui';
import { useSoundpadOptional } from '../application/soundpad.context';
import './soundpad.css';

export function SoundpadDockControl() {
  const soundpad = useSoundpadOptional();
  if (!soundpad) return null;

  const { popoverOpen, activePlayback, mutedLocal, triggerRef, togglePopover } =
    soundpad;

  const isPlayingClosed = Boolean(activePlayback) && !popoverOpen;
  const label = mutedLocal ? 'Abrir Soundpad (silenciado)' : 'Abrir Soundpad';

  return (
    <button
      ref={triggerRef}
      type="button"
      className={`voxa-dock-btn voxa-soundpad-trigger ${
        popoverOpen ? 'voxa-dock-btn--active-accent' : ''
      } ${isPlayingClosed ? 'voxa-soundpad-trigger--playing' : ''}`.trim()}
      onClick={togglePopover}
      aria-haspopup="dialog"
      aria-expanded={popoverOpen}
      aria-pressed={popoverOpen}
      aria-controls="voxa-soundpad-popover"
      aria-label={label}
      title="Soundpad"
    >
      <IconSoundpad size={17} />
      {isPlayingClosed ? (
        <span className="voxa-soundpad-trigger__dot" aria-hidden="true" />
      ) : null}
    </button>
  );
}
