import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
} from 'react';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import {
  Badge,
  IconCheck,
  IconNoiseSuppression,
  IconX,
} from '../../../shared/ui';
import { useVoiceInternal } from '../application/voice.context';
import {
  getNoiseSuppressionLabel,
  type NoiseSuppressionMode,
} from '../domain/noise-suppression';

interface NoiseOptionDef {
  mode: NoiseSuppressionMode;
  label: string;
  description: string;
}

const NOISE_OPTIONS: readonly NoiseOptionDef[] = [
  {
    mode: 'off',
    label: 'Desligado',
    description: 'Áudio original do microfone, sem filtragem.',
  },
  {
    mode: 'standard',
    label: 'Padrão',
    description: 'Filtro de voz adaptativo que reduz ruídos leves sem abafar.',
  },
  {
    mode: 'strong',
    label: 'Forte',
    description: 'Corta teclado, ventilador e chiado agudo com gate adaptativo.',
  },
] as const;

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

export interface NoiseSuppressionControlProps {
  triggerRef: MutableRefObject<HTMLButtonElement | null>;
}

export function NoiseSuppressionControl({
  triggerRef,
}: NoiseSuppressionControlProps) {
  const { noiseSuppressionMode = 'standard', switchingNoiseSuppression = false } =
    useVoiceBridge();
  const { noisePopoverOpen = false, setNoisePopoverOpen } = useVoiceInternal();

  const modeLabel = getNoiseSuppressionLabel(noiseSuppressionMode);

  return (
    <button
      ref={triggerRef}
      type="button"
      className={`voxa-dock-btn voxa-noise-trigger voxa-noise-trigger--${noiseSuppressionMode} ${
        noisePopoverOpen ? 'voxa-dock-btn--active-accent' : ''
      }`.trim()}
      onClick={() => setNoisePopoverOpen?.(!noisePopoverOpen)}
      disabled={switchingNoiseSuppression}
      aria-haspopup="dialog"
      aria-expanded={noisePopoverOpen}
      aria-controls="voxa-noise-popover"
      aria-label={`Supressor de ruído: ${modeLabel}`}
      title={`Supressor de ruído (${modeLabel})`}
    >
      <IconNoiseSuppression size={17} />
      {noiseSuppressionMode !== 'off' ? (
        <span
          className={`voxa-noise-trigger__dot voxa-noise-trigger__dot--${noiseSuppressionMode}`}
          aria-hidden="true"
        />
      ) : null}
    </button>
  );
}

export function NoiseSuppressionStagePill() {
  const { noiseSuppressionMode = 'standard' } = useVoiceBridge();
  const { noisePopoverOpen = false, setNoisePopoverOpen } = useVoiceInternal();
  const modeLabel = getNoiseSuppressionLabel(noiseSuppressionMode);

  return (
    <button
      type="button"
      className={`voxa-noise-stage-pill voxa-noise-stage-pill--${noiseSuppressionMode}`}
      onClick={() => setNoisePopoverOpen?.(!noisePopoverOpen)}
      aria-haspopup="dialog"
      aria-expanded={noisePopoverOpen}
      aria-controls="voxa-noise-popover"
      aria-label={`Supressor de ruído: ${modeLabel}`}
      title={`Supressor de ruído (${modeLabel})`}
    >
      <IconNoiseSuppression size={14} />
      <span>Ruído: {modeLabel}</span>
    </button>
  );
}

export interface NoiseSuppressionPopoverProps {
  triggerRef: MutableRefObject<HTMLButtonElement | null>;
}

export function NoiseSuppressionPopover({
  triggerRef,
}: NoiseSuppressionPopoverProps) {
  const {
    noiseSuppressionMode = 'standard',
    switchingNoiseSuppression = false,
    muted,
    setNoiseSuppressionMode,
  } = useVoiceBridge();
  const { noisePopoverOpen = false, setNoisePopoverOpen } = useVoiceInternal();

  const isMobile = useIsMobileViewport();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!noisePopoverOpen) return;
    const selectedIndex = Math.max(
      0,
      NOISE_OPTIONS.findIndex((opt) => opt.mode === noiseSuppressionMode),
    );
    const timer = window.setTimeout(() => {
      optionRefs.current[selectedIndex]?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [noisePopoverOpen]);

  useEffect(() => {
    if (!noisePopoverOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setNoisePopoverOpen?.(false);
      triggerRef.current?.focus();
    };

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setNoisePopoverOpen?.(false);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [noisePopoverOpen, setNoisePopoverOpen, triggerRef]);

  if (!noisePopoverOpen) {
    return null;
  }

  const modeLabel = getNoiseSuppressionLabel(noiseSuppressionMode);
  const badgeTone =
    noiseSuppressionMode === 'strong'
      ? 'success'
      : noiseSuppressionMode === 'standard'
        ? 'accent'
        : 'neutral';

  const handleRadioKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      const next = (index + 1) % NOISE_OPTIONS.length;
      optionRefs.current[next]?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = (index - 1 + NOISE_OPTIONS.length) % NOISE_OPTIONS.length;
      optionRefs.current[prev]?.focus();
    }
  };

  return (
    <>
      {isMobile ? (
        <div
          className="voxa-noise-backdrop"
          aria-hidden="true"
          onClick={() => {
            setNoisePopoverOpen?.(false);
            triggerRef.current?.focus();
          }}
        />
      ) : null}

      <div
        ref={popoverRef}
        id="voxa-noise-popover"
        role="dialog"
        aria-modal={isMobile}
        aria-label="Supressor de ruído"
        className="voxa-noise-popover voxa-glass-floating"
      >
        {isMobile ? (
          <div className="voxa-noise-sheet-handle" aria-hidden="true" />
        ) : null}

        <div className="voxa-noise-popover__header">
          <div className="voxa-noise-popover__title-wrap">
            <IconNoiseSuppression
              size={16}
              className="voxa-noise-popover__title-icon"
            />
            <h2 className="voxa-noise-popover__title">Supressor de ruído</h2>
            <Badge tone={badgeTone}>{modeLabel}</Badge>
          </div>
          <button
            type="button"
            className="voxa-noise-popover__close"
            onClick={() => {
              setNoisePopoverOpen?.(false);
              triggerRef.current?.focus();
            }}
            aria-label="Fechar supressor de ruído"
            title="Fechar supressor de ruído"
          >
            <IconX size={15} />
          </button>
        </div>

        <div
          className="voxa-noise-options"
          role="radiogroup"
          aria-label="Nível de supressão de ruído"
        >
          {NOISE_OPTIONS.map((opt, idx) => {
            const selected = noiseSuppressionMode === opt.mode;
            return (
              <button
                key={opt.mode}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={switchingNoiseSuppression}
                className={`voxa-noise-option ${
                  selected ? `voxa-noise-option--selected-${opt.mode}` : ''
                }`.trim()}
                onClick={() => {
                  void setNoiseSuppressionMode?.(opt.mode);
                }}
                onKeyDown={(e) => handleRadioKeyDown(e, idx)}
              >
                <div className="voxa-noise-option__body">
                  <span className="voxa-noise-option__label">{opt.label}</span>
                  <span className="voxa-noise-option__desc">
                    {opt.description}
                  </span>
                </div>
                {selected ? (
                  <IconCheck
                    size={16}
                    className={`voxa-noise-option__check voxa-noise-option__check--${opt.mode}`}
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        {muted ? (
          <p className="voxa-noise-popover__muted-note" role="status">
            Microfone silenciado — o filtro será aplicado quando você reativá-lo.
          </p>
        ) : null}
      </div>
    </>
  );
}
