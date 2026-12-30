import { IconChevronUp, IconListMusic, IconMusic, IconPause, IconPlay, IconSkipForward } from '../../../shared/ui';
import { useMusicOptional } from '../application/music.context';
import './music.css';

export function MusicMiniPlayer() {
  const music = useMusicOptional();
  if (!music) return null;
  const { state, viewStatus } = music;
  const current = state?.currentTrack ?? null;
  const active = viewStatus !== 'idle' && Boolean(current);

  if (!active) {
    return (
      <button
        type="button"
        className="voxa-dock-btn voxa-music-dock-trigger"
        onClick={music.openPanel}
        aria-label="Abrir música da sala"
        aria-expanded={music.panelOpen}
        aria-pressed={music.panelOpen}
        title="Abrir música da sala"
      >
        <IconMusic size={17} />
      </button>
    );
  }

  const statusLabel =
    viewStatus === 'loading'
      ? 'Preparando áudio…'
      : viewStatus === 'playing'
        ? 'Tocando'
        : viewStatus === 'paused'
          ? 'Pausado'
          : 'Não foi possível tocar';

  return (
    <div className="voxa-voice-dock__music" aria-label="Mini player de música">
      <div className="voxa-music-mini__cover-wrap" aria-hidden="true">
        {current?.thumbnailUrl ? (
          <img className="voxa-music-mini__cover" src={current.thumbnailUrl} alt="" loading="lazy" />
        ) : (
          <div className="voxa-music-mini__cover voxa-music-mini__cover--fallback">
            <IconMusic size={14} />
          </div>
        )}
      </div>

      <div className="voxa-music-mini__meta">
        <p className="voxa-music-mini__title" title={current?.title ?? 'Zunir Música'}>
          {current?.title ?? 'Zunir Música'}
        </p>
        <p className="voxa-music-mini__status">{statusLabel}</p>
      </div>

      <button
        type="button"
        className="voxa-dock-btn"
        onClick={() => void music.togglePlay()}
        disabled={viewStatus === 'loading' || viewStatus === 'error'}
        aria-pressed={viewStatus === 'playing'}
        aria-label={viewStatus === 'playing' ? 'Pausar música' : 'Retomar música'}
        title={viewStatus === 'playing' ? 'Pausar música' : viewStatus === 'loading' ? 'Carregando música' : 'Retomar música'}
      >
        {viewStatus === 'playing' ? <IconPause size={16} /> : <IconPlay size={16} />}
      </button>

      <button
        type="button"
        className="voxa-dock-btn voxa-music-mini__skip"
        onClick={() => void music.skip()}
        aria-label="Pular música"
        title="Pular música"
      >
        <IconSkipForward size={16} />
      </button>

      <button
        type="button"
        className={`voxa-dock-btn ${music.panelOpen ? 'voxa-dock-btn--active-accent' : ''}`.trim()}
        onClick={music.openPanel}
        aria-label="Abrir painel de música"
        title="Abrir painel de música"
        aria-expanded={music.panelOpen}
        aria-pressed={music.panelOpen}
      >
        {music.panelOpen ? <IconChevronUp size={16} /> : <IconListMusic size={16} />}
      </button>
    </div>
  );
}
