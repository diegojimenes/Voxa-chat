import { useRef, useState } from 'react';
import {
  Badge,
  Button,
  IconAlertCircle,
  IconChevronDown,
  IconChevronUp,
  IconHeadphoneOff,
  IconListMusic,
  IconMusic,
  IconPause,
  IconPlay,
  IconPlus,
  IconSearch,
  IconSkipForward,
  IconSquare,
  IconTrash2,
  IconVolume2,
  IconVolumeX,
  IconX,
} from '../../../shared/ui';
import { useMusicOptional } from '../application/music.context';
import { formatMusicDurationLabel, formatMusicTime } from '../domain/music-sync';
import { looksLikeYouTubeLinkInput } from '../domain/music-url';
import './music.css';

function statusBadge(status: string) {
  switch (status) {
    case 'loading':
      return <Badge tone="neutral">Preparando áudio…</Badge>;
    case 'playing':
      return <Badge tone="success">Tocando</Badge>;
    case 'paused':
      return <Badge tone="neutral">Pausado</Badge>;
    case 'error':
      return <Badge tone="danger">Não foi possível tocar</Badge>;
    default:
      return <Badge tone="neutral">Pronto</Badge>;
  }
}

export function MusicPanel() {
  const music = useMusicOptional();
  const [input, setInput] = useState('');
  const [localSeekMs, setLocalSeekMs] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);

  if (!music) return null;

  const { state, viewStatus, positionMs, durationMs } = music;
  const current = state?.currentTrack ?? null;
  const queue = state?.queue ?? [];
  const maxQueue = state?.maxQueueSize ?? 30;

  const shownPositionMs = localSeekMs ?? positionMs;
  const shownPositionSec = Math.floor(shownPositionMs / 1000);
  const durationSec = Math.floor(durationMs / 1000);

  const canControlPlayback = viewStatus === 'playing' || viewStatus === 'paused';
  const canSkip = viewStatus === 'playing' || viewStatus === 'paused' || viewStatus === 'loading';
  const canStop = viewStatus !== 'idle';

  const queueFull = queue.length >= maxQueue;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = input.trim();
    if (!value) return;
    await music.submitInput(value);
    if (looksLikeYouTubeLinkInput(value) || /^https?:\/\//i.test(value)) {
      setInput('');
    }
  };

  const onSeekCommit = async (value: number) => {
    setLocalSeekMs(null);
    await music.seek(value * 1000);
  };

  const volumePercent = Math.round(music.volume * 100);
  const emptyState = !current && viewStatus === 'idle';

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || !music.panelOpen) return;
    e.preventDefault();
    e.stopPropagation();
    music.togglePanel();
    const toggleBtn = panelRef.current?.querySelector<HTMLButtonElement>(
      '.voxa-music-panel__header button',
    );
    toggleBtn?.focus();
  };

  return (
    <section
      ref={panelRef}
      className="voxa-music-panel"
      aria-label="Painel do Zunir Música"
      onKeyDown={handlePanelKeyDown}
    >
      <div className="voxa-music-panel__header">
        <div className="voxa-music-panel__title-wrap">
          <IconMusic size={18} className="voxa-music-panel__title-icon" />
          <span className="voxa-music-panel__title">Zunir Música</span>
          {statusBadge(viewStatus)}
        </div>
        <Button
          variant="ghost"
          size="sm"
          iconOnly
          onClick={music.togglePanel}
          aria-label={music.panelOpen ? 'Recolher painel de música' : 'Expandir painel de música'}
          aria-expanded={music.panelOpen}
          aria-pressed={music.panelOpen}
          title={music.panelOpen ? 'Recolher painel de música' : 'Expandir painel de música'}
        >
          {music.panelOpen ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
        </Button>
      </div>

      {!music.panelOpen ? (
        <button
          type="button"
          className="voxa-music-panel__summary"
          onClick={music.openPanel}
          aria-label="Expandir painel de música"
          aria-expanded={music.panelOpen}
        >
          <span className="voxa-music-panel__summary-text">
            {current
              ? `Zunir Música · ${viewStatus === 'playing' ? 'Tocando' : viewStatus === 'loading' ? 'Preparando áudio…' : viewStatus === 'paused' ? 'Pausado' : 'Não foi possível tocar'}: ${current.title}`
              : 'Zunir Música · Pronto para tocar'}
          </span>
          <IconChevronDown size={16} />
        </button>
      ) : (
        <div className="voxa-music-panel__body">
          {music.autoplayBlocked ? (
            <div className="voxa-music-panel__autoplay" role="status" aria-live="polite">
              <div className="voxa-music-panel__autoplay-text">
                <IconAlertCircle size={16} />
                <span>O navegador bloqueou o som. Clique para ativar a música.</span>
              </div>
              <Button variant="primary" size="sm" onClick={() => void music.unlockAudio()}>
                Ativar som da música
              </Button>
            </div>
          ) : null}

          {emptyState ? (
            <div className="voxa-music-now voxa-music-now--empty">
              <div className="voxa-music-now__empty-icon">
                <IconMusic size={22} />
              </div>
              <div className="voxa-music-now__empty-copy">
                <p className="voxa-music-now__empty-title">Nada tocando agora</p>
                <p className="voxa-music-now__empty-text">Busque uma música no YouTube ou cole um link para começar.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const el = document.getElementById('voxa-music-search-input');
                  el?.focus();
                }}
              >
                Buscar música
              </Button>
            </div>
          ) : current ? (
            <div className="voxa-music-now">
              <div className="voxa-music-now__media">
                {current.thumbnailUrl ? (
                  <img className="voxa-music-now__cover" src={current.thumbnailUrl} alt="" loading="lazy" />
                ) : (
                  <div className="voxa-music-now__cover voxa-music-now__cover--fallback" aria-hidden="true">
                    <IconMusic size={24} />
                  </div>
                )}
                <div className="voxa-music-now__meta">
                  <p className="voxa-music-now__eyebrow">Zunir Música</p>
                  <p className="voxa-music-now__title" title={current.title}>{current.title}</p>
                  <p className="voxa-music-now__channel" title={current.channelName}>{current.channelName || 'YouTube'}</p>
                  <p className="voxa-music-now__requested">Pedido por {current.requestedBy.displayName}</p>
                </div>
              </div>

              <div className="voxa-music-now__progress">
                <div className="voxa-music-now__times">
                  <span>{formatMusicTime(shownPositionSec)}</span>
                  <span>{formatMusicTime(durationSec)}</span>
                </div>
                <input
                  className="voxa-music-slider voxa-music-slider--seek"
                  type="range"
                  min={0}
                  max={Math.max(durationSec, 0)}
                  value={Math.min(shownPositionSec, durationSec)}
                  disabled={!canControlPlayback || durationSec <= 0}
                  aria-label="Progresso da música"
                  aria-valuetext={`${formatMusicTime(shownPositionSec)} de ${formatMusicTime(durationSec)}`}
                  onChange={(e) => setLocalSeekMs(Number(e.target.value) * 1000)}
                  onMouseUp={(e) => void onSeekCommit(Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => void onSeekCommit(Number((e.target as HTMLInputElement).value))}
                  onKeyUp={(e) => {
                    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
                      void onSeekCommit(Number((e.target as HTMLInputElement).value));
                    }
                  }}
                />
              </div>

              <div className="voxa-music-now__controls">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void music.togglePlay()}
                  disabled={viewStatus === 'loading' || !canControlPlayback}
                  aria-pressed={viewStatus === 'playing'}
                  aria-label={viewStatus === 'playing' ? 'Pausar música' : 'Retomar música'}
                  title={viewStatus === 'playing' ? 'Pausar música' : 'Retomar música'}
                >
                  {viewStatus === 'playing' ? <IconPause size={16} /> : <IconPlay size={16} />}
                  <span>{viewStatus === 'playing' ? 'Pausar' : 'Retomar'}</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void music.skip()}
                  disabled={!canSkip}
                  aria-label="Pular música"
                  title="Pular música"
                >
                  <IconSkipForward size={16} />
                  <span>Pular</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="voxa-music-danger-btn"
                  onClick={() => void music.stop()}
                  disabled={!canStop}
                  aria-label="Parar música"
                  title="Parar música"
                >
                  <IconSquare size={16} />
                  <span>Parar</span>
                </Button>
              </div>

              <div className="voxa-music-volume">
                <button
                  type="button"
                  className="voxa-music-volume__mute"
                  onClick={music.toggleMute}
                  aria-pressed={music.mutedLocal}
                  aria-label={music.mutedLocal ? 'Ativar som da música do bot' : 'Silenciar música'}
                  title={music.mutedLocal ? 'Ativar som da música do bot' : 'Silenciar música'}
                >
                  {music.mutedLocal || volumePercent === 0 ? <IconVolumeX size={16} /> : <IconVolume2 size={16} />}
                </button>
                <input
                  className="voxa-music-slider voxa-music-volume__slider"
                  type="range"
                  min={0}
                  max={100}
                  value={volumePercent}
                  aria-label="Volume da música"
                  aria-valuetext={`${volumePercent}%`}
                  onChange={(e) => music.setVolume(Number(e.target.value) / 100)}
                />
                <span className="voxa-music-volume__value" aria-hidden="true">{volumePercent}%</span>
              </div>
              <p className="voxa-music-volume__hint">Afeta só a música para você.</p>
              {music.deafened ? (
                <div className="voxa-music-panel__deaf-warning" role="status">
                  <IconHeadphoneOff size={14} />
                  <span>O áudio da sala está silenciado. Reative o áudio da sala para ouvir a música.</span>
                </div>
              ) : null}
            </div>
          ) : null}

          {music.actionError ? (
            <div className="voxa-music-panel__error" role="status" aria-live="polite">
              <IconAlertCircle size={15} />
              <span>{music.actionError}</span>
            </div>
          ) : null}

          {viewStatus === 'error' && state?.lastError?.message ? (
            <div className="voxa-music-panel__error" role="status" aria-live="polite">
              <IconAlertCircle size={15} />
              <span>{state.lastError.message}</span>
              <Button variant="secondary" size="sm" onClick={() => void music.resume()}>
                Tentar novamente
              </Button>
            </div>
          ) : null}

          <div className="voxa-music-search">
            <form className="voxa-music-search__form" onSubmit={(e) => void handleSubmit(e)}>
              <div className="voxa-music-search__field">
                <IconSearch size={16} className="voxa-music-search__icon" />
                <input
                  id="voxa-music-search-input"
                  className="voxa-music-search__input"
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Buscar no YouTube ou colar link..."
                  aria-label="Buscar no YouTube ou colar link"
                  autoComplete="off"
                />
                {input ? (
                  <button
                    type="button"
                    className="voxa-music-search__clear"
                    onClick={() => { setInput(''); }}
                    aria-label="Limpar busca"
                  >
                    <IconX size={14} />
                  </button>
                ) : null}
                <Button type="submit" variant="primary" size="sm" disabled={music.searchState.loading}>
                  {music.searchState.loading ? 'Buscando...' : 'Buscar'}
                </Button>
              </div>
            </form>

            {input && looksLikeYouTubeLinkInput(input) ? (
              <div className="voxa-music-search__link-hint">
                <Badge tone="accent">Link do YouTube detectado</Badge>
                <span className="voxa-music-search__link-hint-text">Pressione “Buscar” para adicionar à fila.</span>
              </div>
            ) : null}

            {music.searchState.error ? (
              <div className="voxa-music-panel__error" role="status" aria-live="polite">
                <IconAlertCircle size={15} />
                <span>{music.searchState.error}</span>
              </div>
            ) : null}

            {music.searchState.results.length > 0 ? (
              <ul className="voxa-music-results" aria-label="Resultados da busca">
                {music.searchState.results.map((result) => {
                  const inQueue = queue.some((t) => t.id === result.id) || current?.id === result.id;
                  return (
                    <li key={result.id} className="voxa-music-result">
                      {result.thumbnailUrl ? (
                        <img className="voxa-music-result__thumb" src={result.thumbnailUrl} alt="" loading="lazy" />
                      ) : (
                        <div className="voxa-music-result__thumb voxa-music-result__thumb--fallback" aria-hidden="true">
                          <IconMusic size={14} />
                        </div>
                      )}
                      <div className="voxa-music-result__meta">
                        <p className="voxa-music-result__title" title={result.title}>{result.title}</p>
                        <p className="voxa-music-result__channel">
                          <span>{result.channelName || 'YouTube'}</span>
                          <span className="voxa-music-result__dot" aria-hidden="true">·</span>
                          <span className="voxa-music-result__duration">{formatMusicDurationLabel(result.durationSec)}</span>
                        </p>
                      </div>
                      <Button
                        variant={inQueue ? 'secondary' : 'ghost'}
                        size="sm"
                        disabled={inQueue || queueFull}
                        onClick={() => void music.addTrack({ trackId: result.id, result })}
                        aria-label={inQueue ? `Na fila: ${result.title}` : `Adicionar ${result.title} à fila`}
                        title={inQueue ? 'Na fila' : queueFull ? 'A fila está cheia (máximo de 30 músicas)' : 'Adicionar à fila'}
                      >
                        {inQueue ? <IconListMusic size={14} /> : <IconPlus size={14} />}
                        <span>{inQueue ? 'Na fila' : 'Adicionar'}</span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>

          <div className="voxa-music-queue">
            <div className="voxa-music-queue__header">
              <h3 className="voxa-music-queue__title">Próximas na fila</h3>
              <span className="voxa-music-queue__count">{queue.length}/{maxQueue}</span>
            </div>
            {queue.length === 0 ? (
              <p className="voxa-music-queue__empty">
                A fila está vazia. <span className="voxa-music-queue__empty-hint">As próximas músicas adicionadas aparecem aqui.</span>
              </p>
            ) : (
              <ul className="voxa-music-queue__list" aria-label="Fila de músicas">
                {queue.map((track, index) => (
                  <li key={`${track.id}-${track.addedAtMs}-${index}`} className="voxa-music-queue__item">
                    <span className="voxa-music-queue__order">{String(index + 1).padStart(2, '0')}</span>
                    {track.thumbnailUrl ? (
                      <img className="voxa-music-queue__thumb" src={track.thumbnailUrl} alt="" loading="lazy" />
                    ) : (
                      <div className="voxa-music-queue__thumb voxa-music-queue__thumb--fallback" aria-hidden="true">
                        <IconMusic size={14} />
                      </div>
                    )}
                    <div className="voxa-music-queue__meta">
                      <p className="voxa-music-queue__track-title" title={track.title}>{track.title}</p>
                      <p className="voxa-music-queue__track-sub">
                        <span>{formatMusicDurationLabel(track.durationSec)}</span>
                        <span className="voxa-music-result__dot" aria-hidden="true">·</span>
                        <span>Pedido por {track.requestedBy.displayName}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      className="voxa-music-queue__remove"
                      onClick={() => void music.removeFromQueue(track.id)}
                      aria-label={`Remover da fila: ${track.title}`}
                      title="Remover da fila"
                    >
                      <IconTrash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {queueFull ? (
              <p className="voxa-music-queue__full" role="status">A fila está cheia (máximo de 30 músicas).</p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
