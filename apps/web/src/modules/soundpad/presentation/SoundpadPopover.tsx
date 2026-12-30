import type { SoundpadSoundDto } from '@voxa/contracts';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Button,
  ErrorBanner,
  IconAudioLines,
  IconHeadphoneOff,
  IconPlus,
  IconSearch,
  IconSoundpad,
  IconSparkles,
  IconTrash2,
  IconVolume2,
  IconVolumeX,
  IconX,
} from '../../../shared/ui';
import { useSoundpadOptional } from '../application/soundpad.context';
import { formatSoundpadDuration } from '../domain/soundpad-validation';
import { SoundpadCreateForm } from './SoundpadCreateForm';
import './soundpad.css';

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

export function SoundpadPopover() {
  const soundpad = useSoundpadOptional();
  const isMobile = useIsMobileViewport();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmDeleteSound, setConfirmDeleteSound] =
    useState<SoundpadSoundDto | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const popoverOpen = soundpad?.popoverOpen ?? false;

  // Foco inicial ao abrir e limpeza ao fechar
  useEffect(() => {
    if (!popoverOpen) {
      setCreateOpen(false);
      setConfirmDeleteSound(null);
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [popoverOpen]);

  // Fechamento por Escape (em camadas: exclusão -> criação -> popover) e clique fora
  useEffect(() => {
    if (!popoverOpen || !soundpad) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (confirmDeleteSound) {
        setConfirmDeleteSound(null);
        return;
      }
      if (createOpen) {
        setCreateOpen(false);
        return;
      }
      soundpad.closePopover();
      soundpad.triggerRef.current?.focus();
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (soundpad.triggerRef.current?.contains(target)) return;
      soundpad.closePopover();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [popoverOpen, soundpad, confirmDeleteSound, createOpen]);

  const normalizedQuery = query.trim().toLowerCase();

  const { personalItems, officialItems } = useMemo(() => {
    const all = soundpad?.items ?? [];
    const filtered = normalizedQuery
      ? all.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedQuery) ||
            (item.emoji ?? '').toLowerCase().includes(normalizedQuery),
        )
      : all;

    return {
      personalItems: filtered.filter((item) => !item.isOfficial),
      officialItems: filtered.filter((item) => item.isOfficial),
    };
  }, [soundpad?.items, normalizedQuery]);

  if (!soundpad || !popoverOpen) {
    return null;
  }

  const {
    loading,
    activePlayback,
    cooldownRemainingMs,
    volume,
    mutedLocal,
    deafened,
    error,
    personalCount,
    maxPersonalSounds,
    closePopover,
    playSound,
    uploadSound,
    deleteSound,
    setVolume,
    toggleMutedLocal,
    clearError,
    triggerRef,
  } = soundpad;

  const isCooldownActive = cooldownRemainingMs > 0;
  const cooldownSeconds = Math.max(1, Math.ceil(cooldownRemainingMs / 1000));
  const noSearchResults =
    normalizedQuery.length > 0 &&
    personalItems.length === 0 &&
    officialItems.length === 0;

  const handleConfirmDelete = async () => {
    if (!confirmDeleteSound) return;
    setDeletingId(confirmDeleteSound.id);
    try {
      await deleteSound(confirmDeleteSound.id);
      setConfirmDeleteSound(null);
    } catch {
      // Erro exibido no ErrorBanner do contexto
    } finally {
      setDeletingId(null);
    }
  };

  const renderPad = (item: SoundpadSoundDto, allowDelete: boolean) => {
    const isPlaying = activePlayback?.sound.id === item.id;
    const isDisabled = isCooldownActive && !isPlaying;
    const durationText = formatSoundpadDuration(item.durationMs);

    return (
      <div key={item.id} className="voxa-soundpad-pad">
        <button
          type="button"
          className={`voxa-soundpad-pad__trigger ${
            isPlaying ? 'voxa-soundpad-pad--playing' : ''
          } ${isDisabled ? 'voxa-soundpad-pad--cooldown' : ''}`.trim()}
          onClick={() => {
            if (isCooldownActive) return;
            void playSound(item.id);
          }}
          disabled={isCooldownActive}
          aria-pressed={isPlaying}
          aria-label={`Tocar ${item.label}, ${durationText}`}
          title={`${item.label} (${durationText})`}
        >
          <span className="voxa-soundpad-pad__emoji" aria-hidden="true">
            {item.emoji || '🔊'}
          </span>
          <span className="voxa-soundpad-pad__name">{item.label}</span>
          <span className="voxa-soundpad-pad__duration voxa-tabular">
            {isPlaying ? (
              <span className="voxa-soundpad-pad__playing-badge">
                <IconAudioLines size={12} />
                <span>Tocando</span>
              </span>
            ) : (
              durationText
            )}
          </span>
        </button>

        {allowDelete ? (
          <button
            type="button"
            className="voxa-soundpad-pad__delete"
            onClick={() => setConfirmDeleteSound(item)}
            aria-label={`Excluir som ${item.label}`}
            title={`Excluir ${item.label}`}
          >
            <IconTrash2 size={12} />
          </button>
        ) : null}
      </div>
    );
  };

  return (
    <>
      {isMobile ? (
        <div
          className="voxa-soundpad-backdrop"
          aria-hidden="true"
          onClick={() => {
            closePopover();
            triggerRef.current?.focus();
          }}
        />
      ) : null}

      <div
        ref={popoverRef}
        id="voxa-soundpad-popover"
        role="dialog"
        aria-modal={isMobile}
        aria-label="Soundpad da sala de voz"
        className="voxa-soundpad-popover voxa-glass-floating"
      >
        {isMobile ? (
          <div className="voxa-soundpad-sheet-handle" aria-hidden="true" />
        ) : null}

        <div className="voxa-soundpad__header">
          <div className="voxa-soundpad__title-wrap">
            <IconSoundpad size={17} className="voxa-soundpad__title-icon" />
            <h2 className="voxa-soundpad__title">Soundpad</h2>
          </div>

          <div className="voxa-soundpad__header-actions">
            <Button
              type="button"
              variant={createOpen ? 'secondary' : 'primary'}
              size="sm"
              aria-expanded={createOpen}
              disabled={!createOpen && personalCount >= maxPersonalSounds}
              onClick={() => setCreateOpen((prev) => !prev)}
            >
              {createOpen ? (
                <span>Fechar</span>
              ) : (
                <>
                  <IconPlus size={14} />
                  <span>Novo som</span>
                </>
              )}
            </Button>
            <button
              type="button"
              className="voxa-soundpad__close"
              onClick={() => {
                closePopover();
                triggerRef.current?.focus();
              }}
              aria-label="Fechar Soundpad"
              title="Fechar Soundpad"
            >
              <IconX size={15} />
            </button>
          </div>
        </div>

        <div className="voxa-soundpad__toolbar">
          <div className="voxa-soundpad__volume">
            <button
              type="button"
              className={`voxa-soundpad__mute-btn ${
                mutedLocal ? 'voxa-soundpad__mute-btn--active' : ''
              }`.trim()}
              onClick={toggleMutedLocal}
              aria-pressed={mutedLocal}
              aria-label={
                mutedLocal ? 'Ativar som do Soundpad' : 'Silenciar Soundpad'
              }
              title={
                mutedLocal ? 'Ativar som do Soundpad' : 'Silenciar Soundpad'
              }
            >
              {mutedLocal ? <IconVolumeX size={15} /> : <IconVolume2 size={15} />}
            </button>
            <input
              type="range"
              className="voxa-soundpad__slider"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              aria-label="Volume do Soundpad"
              aria-valuetext={`${Math.round(volume * 100)}%`}
            />
            <span className="voxa-soundpad__volume-pct voxa-tabular">
              {Math.round(volume * 100)}%
            </span>
          </div>

          <div className="voxa-soundpad__search">
            <IconSearch size={14} className="voxa-soundpad__search-icon" />
            <input
              ref={searchInputRef}
              type="search"
              className="voxa-soundpad__search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrar sons..."
              aria-label="Filtrar sons"
            />
          </div>
        </div>

        {deafened ? (
          <div className="voxa-soundpad__deaf-hint" role="status">
            <IconHeadphoneOff
              size={14}
              className="voxa-soundpad__deaf-hint-icon"
            />
            <span>
              O áudio da sala está silenciado. Seu volume do Soundpad continua
              salvo.
            </span>
          </div>
        ) : null}

        {isCooldownActive ? (
          <div
            className="voxa-soundpad__cooldown-bar voxa-tabular"
            role="status"
            aria-live="polite"
          >
            Aguarde {cooldownSeconds}s para tocar outro som…
          </div>
        ) : null}

        {error ? (
          <div className="voxa-soundpad__error-wrap">
            <ErrorBanner message={error} onDismiss={clearError} />
          </div>
        ) : null}

        <div className="voxa-soundpad__body">
          {createOpen ? (
            <SoundpadCreateForm
              volume={volume}
              mutedLocal={mutedLocal}
              onSubmit={uploadSound}
              onCancel={() => setCreateOpen(false)}
            />
          ) : null}

          {loading && soundpad.items.length === 0 ? (
            <p className="voxa-soundpad__loading">Carregando sons…</p>
          ) : noSearchResults ? (
            <div className="voxa-soundpad__empty">
              <p className="voxa-soundpad__empty-title">
                Nenhum som encontrado para ‘{query.trim()}’.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setQuery('')}
              >
                Limpar filtro
              </Button>
            </div>
          ) : (
            <>
              <section
                className="voxa-soundpad__section"
                aria-label="Meus sons"
              >
                <div className="voxa-soundpad__section-head">
                  <span className="voxa-soundpad__section-label">
                    Meus sons
                  </span>
                  <span className="voxa-soundpad__section-count voxa-tabular">
                    {personalItems.length}
                  </span>
                </div>

                {confirmDeleteSound ? (
                  <div
                    className="voxa-soundpad__confirm-delete"
                    role="alertdialog"
                    aria-label="Confirmar exclusão do som"
                  >
                    <span className="voxa-soundpad__confirm-text">
                      Excluir o som ‘{confirmDeleteSound.label}’?
                    </span>
                    <div className="voxa-soundpad__confirm-actions">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={deletingId === confirmDeleteSound.id}
                        onClick={() => setConfirmDeleteSound(null)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={deletingId === confirmDeleteSound.id}
                        onClick={() => {
                          void handleConfirmDelete();
                        }}
                      >
                        {deletingId === confirmDeleteSound.id
                          ? 'Excluindo…'
                          : 'Excluir'}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {personalItems.length === 0 && !normalizedQuery ? (
                  <div className="voxa-soundpad__empty">
                    <p className="voxa-soundpad__empty-title">
                      Você ainda não adicionou seus sons.
                    </p>
                    <p className="voxa-soundpad__empty-sub">
                      Envie áudios curtos de até 10s (MP3, OGG, WAV ou WebM).
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setCreateOpen(true)}
                    >
                      + Enviar primeiro som
                    </Button>
                  </div>
                ) : personalItems.length > 0 ? (
                  <div className="voxa-soundpad-grid">
                    {personalItems.map((item) => renderPad(item, true))}
                  </div>
                ) : null}
              </section>

              {officialItems.length > 0 ? (
                <section
                  className="voxa-soundpad__section"
                  aria-label="Oficiais Zunir"
                >
                  <div className="voxa-soundpad__section-head">
                    <span className="voxa-soundpad__section-label-group">
                      <span className="voxa-soundpad__section-label">
                        Oficiais Zunir
                      </span>
                      <IconSparkles
                        size={12}
                        className="voxa-soundpad__official-icon"
                      />
                    </span>
                    <span className="voxa-soundpad__section-count voxa-tabular">
                      {officialItems.length}
                    </span>
                  </div>
                  <div className="voxa-soundpad-grid">
                    {officialItems.map((item) => renderPad(item, false))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}
