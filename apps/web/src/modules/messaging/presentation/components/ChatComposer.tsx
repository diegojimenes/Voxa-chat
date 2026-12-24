import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_GIF_SIZE_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  MESSAGE_MAX_LENGTH,
} from '@voxa/contracts';
import {
  Button,
  IconPaperclip,
  IconSend,
  IconSmile,
  IconX,
} from '../../../../shared/ui';

export interface PendingChatFile {
  file: File;
  kind: 'IMAGE' | 'GIF';
  previewUrl: string;
  width?: number;
  height?: number;
}

export interface IncomingChatFileDrop {
  id: number;
  file: File;
}

export interface ChatComposerProps {
  draft?: string;
  onDraftChange?: (value: string) => void;
  placeholder: string;
  inputAriaLabel: string;
  sending?: boolean;
  disabled?: boolean;
  pickerOpen?: boolean;
  onTogglePicker?: () => void;
  onValidationError?: (message: string | null) => void;
  onSubmit: (payload: {
    content: string;
    file: PendingChatFile | null;
  }) => Promise<boolean | void> | boolean | void;
  incomingDropFile?: IncomingChatFileDrop | null;
  renderPicker?: (triggerRef: RefObject<HTMLButtonElement | null>) => ReactNode;
  maxLength?: number;
}

export function validateChatMediaFile(
  file: File,
): { ok: true; kind: 'IMAGE' | 'GIF' } | { ok: false; error: string } {
  if (file.size === 0) {
    return { ok: false, error: 'O arquivo selecionado está vazio.' };
  }

  const mime = file.type.toLowerCase();
  if (mime === 'image/gif') {
    if (file.size > MAX_GIF_SIZE_BYTES) {
      return { ok: false, error: 'O GIF deve ter no máximo 8 MB.' };
    }
    return { ok: true, kind: 'GIF' };
  }

  if (
    ALLOWED_IMAGE_MIME_TYPES.includes(
      mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
    )
  ) {
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return { ok: false, error: 'A imagem deve ter no máximo 5 MB.' };
    }
    return { ok: true, kind: 'IMAGE' };
  }

  return {
    ok: false,
    error: 'Formato não suportado. Envie uma imagem JPG, PNG, WebP ou GIF.',
  };
}

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }
  const mb = (sizeBytes / (1024 * 1024)).toFixed(1).replace('.', ',');
  return `${mb} MB`;
}

export function ChatComposer({
  draft: controlledDraft,
  onDraftChange,
  placeholder,
  inputAriaLabel,
  sending = false,
  disabled = false,
  pickerOpen = false,
  onTogglePicker,
  onValidationError,
  onSubmit,
  incomingDropFile,
  renderPicker,
  maxLength = MESSAGE_MAX_LENGTH,
}: ChatComposerProps) {
  const [internalDraft, setInternalDraft] = useState('');
  const [pendingFile, setPendingFile] = useState<PendingChatFile | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const pendingUrlRef = useRef<string | null>(null);
  const lastDropIdRef = useRef<number | null>(null);

  const draft = controlledDraft !== undefined ? controlledDraft : internalDraft;

  const updateDraft = useCallback(
    (next: string) => {
      if (onDraftChange) {
        onDraftChange(next);
      } else {
        setInternalDraft(next);
      }
    },
    [onDraftChange],
  );

  const reportError = useCallback(
    (message: string | null) => {
      if (onValidationError) {
        onValidationError(message);
      } else {
        setLocalError(message);
      }
    },
    [onValidationError],
  );

  const revokeCurrentPreview = useCallback(() => {
    if (pendingUrlRef.current) {
      URL.revokeObjectURL(pendingUrlRef.current);
      pendingUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeCurrentPreview();
    };
  }, [revokeCurrentPreview]);

  const clearPendingFile = useCallback(() => {
    revokeCurrentPreview();
    setPendingFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [revokeCurrentPreview]);

  const attachFile = useCallback(
    (file: File) => {
      const validation = validateChatMediaFile(file);
      if (!validation.ok) {
        reportError(validation.error);
        return;
      }

      reportError(null);
      revokeCurrentPreview();
      const previewUrl = URL.createObjectURL(file);
      pendingUrlRef.current = previewUrl;
      const item: PendingChatFile = {
        file,
        kind: validation.kind,
        previewUrl,
      };
      setPendingFile(item);

      if (typeof Image !== 'undefined') {
        const probe = new Image();
        probe.onload = () => {
          if (pendingUrlRef.current !== previewUrl) return;
          if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
            setPendingFile((prev) =>
              prev && prev.previewUrl === previewUrl
                ? {
                    ...prev,
                    width: probe.naturalWidth,
                    height: probe.naturalHeight,
                  }
                : prev,
            );
          }
        };
        probe.src = previewUrl;
      }
    },
    [reportError, revokeCurrentPreview],
  );

  useEffect(() => {
    if (!incomingDropFile) return;
    if (lastDropIdRef.current === incomingDropFile.id) return;
    lastDropIdRef.current = incomingDropFile.id;
    attachFile(incomingDropFile.file);
  }, [attachFile, incomingDropFile]);

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    if (picked) {
      attachFile(picked);
    }
    event.target.value = '';
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const items = event.clipboardData?.items;
    let pastedFile: File | null = null;

    if (items) {
      for (const item of Array.from(items)) {
        if (item.kind === 'file' || item.type.startsWith('image/')) {
          const candidate = item.getAsFile();
          if (candidate) {
            pastedFile = candidate;
            break;
          }
        }
      }
    }

    if (!pastedFile && event.clipboardData?.files?.length) {
      pastedFile = event.clipboardData.files[0] ?? null;
    }

    if (pastedFile) {
      event.preventDefault();
      attachFile(pastedFile);
    }
  };

  const handleFormSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending || disabled) return;

    const trimmed = draft.trim();
    if (trimmed.length === 0 && !pendingFile) {
      reportError('Digite uma mensagem ou anexe uma mídia antes de enviar.');
      return;
    }

    reportError(null);
    const result = await onSubmit({ content: trimmed, file: pendingFile });
    if (result !== false) {
      if (controlledDraft === undefined) {
        setInternalDraft('');
      }
      clearPendingFile();
    }
  };

  const hasContent = draft.trim().length > 0 || pendingFile !== null;

  return (
    <div className="voxa-chat-composer-shell">
      {renderPicker ? renderPicker(pickerTriggerRef) : null}

      {!onValidationError && localError ? (
        <div className="voxa-chat-composer__inline-error" role="alert">
          {localError}
        </div>
      ) : null}

      <form
        className={`voxa-chat-composer voxa-glass-floating ${
          pendingFile ? 'voxa-chat-composer--has-preview' : ''
        }`.trim()}
        onSubmit={handleFormSubmit}
      >
        {pendingFile ? (
          <div className="voxa-chat-composer__preview-strip">
            <div className="voxa-chat-composer__preview-card">
              <img
                className="voxa-chat-composer__preview-thumb"
                src={pendingFile.previewUrl}
                alt={`Prévia de ${pendingFile.file.name}`}
              />
              {pendingFile.kind === 'GIF' ? (
                <span className="voxa-chat-composer__preview-tag">GIF</span>
              ) : null}
              <div className="voxa-chat-composer__preview-meta">
                <span className="voxa-chat-composer__preview-name">
                  {pendingFile.file.name}
                </span>
                <span className="voxa-chat-composer__preview-size">
                  {formatFileSize(pendingFile.file.size)}
                </span>
              </div>
              <button
                type="button"
                className="voxa-chat-composer__preview-remove"
                onClick={clearPendingFile}
                disabled={sending}
                aria-label="Remover anexo"
                title="Remover anexo"
              >
                <IconX size={13} />
              </button>
            </div>
          </div>
        ) : null}

        <div className="voxa-chat-composer__row">
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
            className="voxa-sr-only"
            aria-label="Selecionar imagem ou GIF para enviar"
            onChange={handleFileInputChange}
            disabled={sending || disabled}
          />

          <button
            type="button"
            className="voxa-composer-icon-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending || disabled}
            aria-label="Anexar imagem ou GIF"
            title="Anexar imagem ou GIF"
          >
            <IconPaperclip size={17} />
          </button>

          {onTogglePicker ? (
            <button
              ref={pickerTriggerRef}
              type="button"
              className={`voxa-composer-icon-btn ${
                pickerOpen ? 'voxa-composer-icon-btn--active' : ''
              }`.trim()}
              onClick={onTogglePicker}
              disabled={sending || disabled}
              aria-label={
                pickerOpen
                  ? 'Fechar figurinhas e GIFs'
                  : 'Abrir figurinhas e GIFs'
              }
              aria-expanded={pickerOpen}
              title="Figurinhas e GIFs"
            >
              <IconSmile size={17} />
            </button>
          ) : null}

          <input
            className="voxa-chat-composer__input"
            aria-label={inputAriaLabel}
            placeholder={
              pendingFile ? 'Adicione uma legenda opcional...' : placeholder
            }
            value={draft}
            onChange={(e) => updateDraft(e.target.value)}
            onPaste={handlePaste}
            disabled={sending || disabled}
            maxLength={maxLength}
          />

          <Button
            type="submit"
            size="sm"
            className="voxa-chat-composer__send"
            disabled={sending || disabled || !hasContent}
            aria-label={sending ? 'Enviando mensagem' : 'Enviar'}
          >
            <IconSend size={15} />
            <span className="voxa-send-label">
              {sending ? 'Enviando...' : 'Enviar'}
            </span>
          </Button>
        </div>
      </form>
    </div>
  );
}
