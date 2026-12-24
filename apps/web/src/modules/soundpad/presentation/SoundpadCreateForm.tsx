import {
  SOUNDPAD_EMOJI_MAX_LENGTH,
  SOUNDPAD_LABEL_MAX_LENGTH,
  type SoundpadSoundDto,
} from '@voxa/contracts';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Button,
  IconPlay,
  IconSquare,
  IconUpload,
} from '../../../shared/ui';
import { clampSoundpadVolume } from '../domain/soundpad-storage';
import type { UploadSoundpadSoundInput } from '../domain/soundpad.types';
import {
  deriveDefaultSoundLabel,
  formatSoundpadDuration,
  measureAudioFileDurationMs,
  validateSoundpadDurationMs,
  validateSoundpadFileBasics,
} from '../domain/soundpad-validation';

const QUICK_EMOJIS = ['🔊', '👏', '😂', '🥁', '🎺', '🔔', '🔥', '🎉', '🚨', '💀'] as const;

export interface SoundpadCreateFormProps {
  volume: number;
  mutedLocal: boolean;
  onSubmit: (input: UploadSoundpadSoundInput) => Promise<SoundpadSoundDto>;
  onCancel: () => void;
}

export function SoundpadCreateForm({
  volume,
  mutedLocal,
  onSubmit,
  onCancel,
}: SoundpadCreateFormProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [validatingDuration, setValidatingDuration] = useState(false);
  const [label, setLabel] = useState('');
  const [emoji, setEmoji] = useState('🔊');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  const stopPreview = useCallback(() => {
    const audio = previewAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      previewAudioRef.current = null;
    }
    setPreviewPlaying(false);
  }, []);

  const revokePreviewUrl = useCallback(() => {
    stopPreview();
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, [stopPreview]);

  useEffect(() => {
    return () => {
      revokePreviewUrl();
    };
  }, [revokePreviewUrl]);

  useEffect(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.volume = clampSoundpadVolume(volume);
      previewAudioRef.current.muted = mutedLocal;
    }
  }, [volume, mutedLocal]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    revokePreviewUrl();
    setValidationError(null);
    setDurationMs(null);
    setFile(null);

    if (!selected) return;

    const basics = validateSoundpadFileBasics(selected);
    if (!basics.ok) {
      setValidationError(basics.error ?? 'Arquivo inválido.');
      return;
    }

    setValidatingDuration(true);
    try {
      const measuredMs = await measureAudioFileDurationMs(selected);
      const durCheck = validateSoundpadDurationMs(measuredMs);
      if (!durCheck.ok) {
        setValidationError(
          durCheck.error ?? 'O áudio precisa ter no máximo 10 segundos.',
        );
        return;
      }

      previewUrlRef.current = URL.createObjectURL(selected);
      setFile(selected);
      setDurationMs(measuredMs);
      if (!label.trim()) {
        setLabel(deriveDefaultSoundLabel(selected.name));
      }
    } catch (err: unknown) {
      setValidationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler este arquivo de áudio.',
      );
    } finally {
      setValidatingDuration(false);
    }
  };

  const handleTogglePreview = () => {
    if (previewPlaying) {
      stopPreview();
      return;
    }
    if (!previewUrlRef.current) return;

    const audio = new Audio(previewUrlRef.current);
    audio.volume = clampSoundpadVolume(volume);
    audio.muted = mutedLocal;
    audio.onended = () => {
      setPreviewPlaying(false);
    };
    previewAudioRef.current = audio;
    setPreviewPlaying(true);

    if (typeof audio.play === 'function') {
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') {
        void promise.catch(() => {
          setPreviewPlaying(false);
        });
      }
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || durationMs === null || validatingDuration) return;

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setValidationError('Informe um nome curto para o som.');
      return;
    }

    stopPreview();
    setSubmitting(true);
    setValidationError(null);
    try {
      await onSubmit({
        file,
        label: trimmedLabel,
        emoji: emoji.trim() || undefined,
      });
      revokePreviewUrl();
      onCancel();
    } catch (err: unknown) {
      setValidationError(
        err instanceof Error ? err.message : 'Não foi possível enviar o som.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const canSave =
    Boolean(file) &&
    durationMs !== null &&
    !validatingDuration &&
    label.trim().length > 0 &&
    !submitting;

  return (
    <form
      className="voxa-soundpad-create"
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      aria-label="Adicionar novo som"
    >
      <input
        ref={fileInputRef}
        id={fileInputId}
        type="file"
        className="voxa-sr-only"
        accept="audio/mpeg,audio/ogg,audio/wav,audio/webm,.mp3,.ogg,.wav,.webm"
        onChange={(e) => {
          void handleFileChange(e);
        }}
        disabled={submitting}
      />

      <div className="voxa-soundpad-create__file-row">
        <button
          type="button"
          className="voxa-soundpad-create__file-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={submitting || validatingDuration}
        >
          <IconUpload size={15} />
          {validatingDuration ? (
            <span>Validando duração…</span>
          ) : file && durationMs !== null ? (
            <span className="voxa-soundpad-create__file-meta">
              <span className="voxa-soundpad-create__file-name">
                {file.name}
              </span>
              <span className="voxa-soundpad-create__file-dur voxa-tabular">
                {formatSoundpadDuration(durationMs)}
              </span>
              <span className="voxa-soundpad-create__file-change">Trocar</span>
            </span>
          ) : (
            <span>Escolher áudio (MP3, OGG, WAV, WebM · até 10s e 2 MB)</span>
          )}
        </button>
      </div>

      {file && durationMs !== null ? (
        <div className="voxa-soundpad-create__preview-row">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleTogglePreview}
            disabled={submitting}
          >
            {previewPlaying ? (
              <>
                <IconSquare size={13} />
                <span>Parar prévia</span>
              </>
            ) : (
              <>
                <IconPlay size={13} />
                <span>Ouvir prévia</span>
              </>
            )}
          </Button>
        </div>
      ) : null}

      <div className="voxa-soundpad-create__field">
        <input
          type="text"
          className="voxa-soundpad-create__input"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={SOUNDPAD_LABEL_MAX_LENGTH}
          placeholder="Nome curto (ex.: Aplausos)"
          aria-label="Nome do som"
          disabled={submitting}
        />
      </div>

      <div className="voxa-soundpad-create__emoji-row">
        <div
          className="voxa-soundpad-create__emoji-chips"
          role="group"
          aria-label="Sugestões de emoji"
        >
          {QUICK_EMOJIS.map((item) => (
            <button
              key={item}
              type="button"
              className={`voxa-soundpad-create__emoji-chip ${
                emoji === item ? 'voxa-soundpad-create__emoji-chip--active' : ''
              }`.trim()}
              onClick={() => setEmoji(item)}
              aria-pressed={emoji === item}
              aria-label={`Selecionar emoji ${item}`}
              disabled={submitting}
            >
              {item}
            </button>
          ))}
        </div>
        <input
          type="text"
          className="voxa-soundpad-create__emoji-custom"
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          maxLength={SOUNDPAD_EMOJI_MAX_LENGTH}
          aria-label="Emoji personalizado"
          title="Emoji personalizado"
          disabled={submitting}
        />
      </div>

      {validationError ? (
        <p className="voxa-soundpad-create__error" role="status" aria-live="polite">
          {validationError}
        </p>
      ) : null}

      <div className="voxa-soundpad-create__actions">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            revokePreviewUrl();
            onCancel();
          }}
          disabled={submitting}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!canSave}
        >
          {submitting ? 'Salvando…' : 'Salvar som'}
        </Button>
      </div>
    </form>
  );
}
