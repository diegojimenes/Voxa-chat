import { resolveServerAssetUrl } from '../../../../shared/infrastructure/http/server-url';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import {
  ALLOWED_STICKER_MIME_TYPES,
  MAX_STICKER_SIZE_BYTES,
} from '@voxa/contracts';
import { ApiError } from '../../../../shared/infrastructure/http/api-client';
import {
  Button,
  ErrorBanner,
  IconFilm,
  IconPlus,
  IconSearch,
  IconSticker,
  IconTrash2,
  IconUpload,
  IconX,
  Spinner,
} from '../../../../shared/ui';
import type {
  GifItemDto,
  StickerDto,
  StickerPackDto,
} from '../../domain/messaging.types';
import {
  chatMediaApi,
  type ChatMediaApi,
} from '../../infrastructure/chat-media.api';

export type MediaPickerTab = 'stickers' | 'gifs';

export interface MediaPickerPopoverProps {
  open: boolean;
  onClose: () => void;
  onSelectSticker: (sticker: StickerDto) => Promise<void> | void;
  onSelectGif: (gif: GifItemDto) => Promise<void> | void;
  onUploadGifFile: (file: File) => void;
  api?: ChatMediaApi;
  busy?: boolean;
  triggerRef?: RefObject<HTMLElement | null>;
}

const GIF_SEARCH_DEBOUNCE_MS = 280;

export function validateStickerFile(file: File): string | null {
  if (file.size === 0) {
    return 'O arquivo da figurinha está vazio.';
  }
  const mime = file.type.toLowerCase();
  if (
    !ALLOWED_STICKER_MIME_TYPES.includes(
      mime as (typeof ALLOWED_STICKER_MIME_TYPES)[number],
    )
  ) {
    return 'Formato inválido. Para figurinhas, envie PNG ou WebP.';
  }
  if (file.size > MAX_STICKER_SIZE_BYTES) {
    return 'A figurinha deve ter no máximo 1 MB.';
  }
  return null;
}

function toSafeBlobUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'blob:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function MediaPickerPopover({
  open,
  onClose,
  onSelectSticker,
  onSelectGif,
  onUploadGifFile,
  api = chatMediaApi,
  busy = false,
  triggerRef,
}: MediaPickerPopoverProps) {
  const [activeTab, setActiveTab] = useState<MediaPickerTab>('stickers');
  const [packs, setPacks] = useState<StickerPackDto[]>([]);
  const [stickersLoading, setStickersLoading] = useState(false);
  const [stickersLoaded, setStickersLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newStickerFile, setNewStickerFile] = useState<File | null>(null);
  const [newStickerPreview, setNewStickerPreview] = useState<string | null>(null);
  const [newStickerLabel, setNewStickerLabel] = useState('');
  const [creatingSticker, setCreatingSticker] = useState(false);

  const [confirmDeleteSticker, setConfirmDeleteSticker] =
    useState<StickerDto | null>(null);
  const [deletingStickerId, setDeletingStickerId] = useState<string | null>(null);

  const [gifQuery, setGifQuery] = useState('');
  const [gifs, setGifs] = useState<GifItemDto[]>([]);
  const [gifsLoading, setGifsLoading] = useState(false);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const gifUploadInputRef = useRef<HTMLInputElement | null>(null);
  const stickerPreviewUrlRef = useRef<string | null>(null);

  const clearStickerPreview = useCallback(() => {
    if (stickerPreviewUrlRef.current) {
      URL.revokeObjectURL(stickerPreviewUrlRef.current);
      stickerPreviewUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearStickerPreview();
    };
  }, [clearStickerPreview]);

  const loadStickers = useCallback(async () => {
    setStickersLoading(true);
    setError(null);
    try {
      const response = await api.listStickers('all');
      setPacks(Array.isArray(response.packs) ? response.packs : []);
      setStickersLoaded(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível carregar as figurinhas.',
      );
    } finally {
      setStickersLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (!open) return;
    if (!stickersLoaded && !stickersLoading) {
      void loadStickers();
    }
  }, [loadStickers, open, stickersLoaded, stickersLoading]);

  useEffect(() => {
    if (!open || activeTab !== 'gifs') return;

    const controller = new AbortController();
    const trimmed = gifQuery.trim();
    const delay = trimmed.length === 0 ? 0 : GIF_SEARCH_DEBOUNCE_MS;

    setGifsLoading(true);
    const timer = window.setTimeout(() => {
      api
        .searchGifs(trimmed, 20, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setGifs(Array.isArray(res.items) ? res.items : []);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setGifs([]);
          setError(
            err instanceof ApiError
              ? err.message
              : 'Não foi possível buscar GIFs agora.',
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setGifsLoading(false);
          }
        });
    }, delay);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [activeTab, api, gifQuery, open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [onClose, open, triggerRef]);

  const officialStickers = useMemo(
    () =>
      packs
        .filter((pack) => pack.isOfficial)
        .flatMap((pack) => pack.stickers),
    [packs],
  );

  const customStickers = useMemo(
    () =>
      packs
        .filter((pack) => !pack.isOfficial)
        .flatMap((pack) => pack.stickers),
    [packs],
  );

  const handleStickerFilePick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationError = validateStickerFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    clearStickerPreview();
    const previewUrl = toSafeBlobUrl(URL.createObjectURL(file));
    stickerPreviewUrlRef.current = previewUrl;
    setNewStickerFile(file);
    setNewStickerPreview(previewUrl);
  };

  const resetCreateForm = () => {
    clearStickerPreview();
    setNewStickerFile(null);
    setNewStickerPreview(null);
    setNewStickerLabel('');
    setCreateOpen(false);
  };

  const handleCreateStickerSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!newStickerFile) {
      setError('Selecione uma imagem PNG ou WebP de até 1 MB.');
      return;
    }
    const label = newStickerLabel.trim();
    if (label.length === 0) {
      setError('Informe um nome curto para a figurinha.');
      return;
    }

    setCreatingSticker(true);
    setError(null);
    try {
      const uploaded = await api.uploadChatMedia(newStickerFile, 'sticker');
      const created = await api.createSticker({
        mediaKey: uploaded.mediaKey,
        label,
      });

      setPacks((prev) => {
        const hasCustomPack = prev.some((pack) => !pack.isOfficial);
        if (!hasCustomPack) {
          return [
            {
              slug: created.sticker.packSlug,
              name: created.sticker.packName,
              isOfficial: false,
              stickers: [created.sticker],
            },
            ...prev,
          ];
        }
        return prev.map((pack) =>
          !pack.isOfficial
            ? { ...pack, stickers: [created.sticker, ...pack.stickers] }
            : pack,
        );
      });
      resetCreateForm();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível salvar a figurinha.',
      );
    } finally {
      setCreatingSticker(false);
    }
  };

  const handleConfirmDeleteSticker = async () => {
    if (!confirmDeleteSticker) return;
    const target = confirmDeleteSticker;
    setDeletingStickerId(target.id);
    setError(null);
    try {
      await api.deleteSticker(target.id);
      setPacks((prev) =>
        prev.map((pack) => ({
          ...pack,
          stickers: pack.stickers.filter((item) => item.id !== target.id),
        })),
      );
      setConfirmDeleteSticker(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível excluir a figurinha.',
      );
    } finally {
      setDeletingStickerId(null);
    }
  };

  const handleGifUploadPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    onUploadGifFile(file);
    onClose();
  };

  if (!open) return null;

  return (
    <>
      <div
        className="voxa-media-popover-backdrop"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={popoverRef}
        className="voxa-media-popover voxa-glass-floating"
        role="dialog"
        aria-label="Seletor de figurinhas e GIFs"
      >
        <div className="voxa-media-popover__header">
          <div
            className="voxa-media-tabs"
            role="tablist"
            aria-label="Tipo de mídia"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stickers'}
              className={`voxa-media-tab ${
                activeTab === 'stickers' ? 'voxa-media-tab--active' : ''
              }`.trim()}
              onClick={() => {
                setActiveTab('stickers');
                setError(null);
              }}
            >
              <IconSticker size={14} />
              <span>Figurinhas</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gifs'}
              className={`voxa-media-tab ${
                activeTab === 'gifs' ? 'voxa-media-tab--active' : ''
              }`.trim()}
              onClick={() => {
                setActiveTab('gifs');
                setError(null);
              }}
            >
              <IconFilm size={14} />
              <span>GIFs</span>
            </button>
          </div>

          <button
            type="button"
            className="voxa-media-popover__close"
            onClick={onClose}
            aria-label="Fechar seletor de mídia"
          >
            <IconX size={15} />
          </button>
        </div>

        {error ? (
          <div className="voxa-media-popover__error">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        ) : null}

        {activeTab === 'stickers' ? (
          <div className="voxa-media-popover__body">
            <div className="voxa-media-section-head">
              <span className="voxa-media-section-title">Minhas figurinhas</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (createOpen) {
                    resetCreateForm();
                  } else {
                    setError(null);
                    setCreateOpen(true);
                  }
                }}
              >
                {createOpen ? (
                  <span>Cancelar</span>
                ) : (
                  <>
                    <IconPlus size={13} />
                    <span>Nova figurinha</span>
                  </>
                )}
              </Button>
            </div>

            {createOpen ? (
              <form
                className="voxa-sticker-create"
                onSubmit={handleCreateStickerSubmit}
              >
                <div className="voxa-sticker-create__row">
                  <label className="voxa-sticker-create__upload">
                    <IconUpload size={14} />
                    <span>
                      {newStickerFile
                        ? newStickerFile.name
                        : 'PNG ou WebP (até 1 MB)'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/webp,.png,.webp"
                      className="voxa-sr-only"
                      aria-label="Arquivo da nova figurinha"
                      onChange={handleStickerFilePick}
                      disabled={creatingSticker}
                    />
                  </label>

                  {newStickerPreview && newStickerPreview.startsWith('blob:') ? (
                    <img
                      className="voxa-sticker-create__preview"
                      src={newStickerPreview}
                      alt="Prévia da nova figurinha"
                    />
                  ) : null}
                </div>

                <div className="voxa-sticker-create__actions">
                  <input
                    type="text"
                    className="voxa-sticker-create__input"
                    value={newStickerLabel}
                    onChange={(e) => setNewStickerLabel(e.target.value)}
                    placeholder="Nome curto (ex.: Café)"
                    aria-label="Nome da figurinha"
                    maxLength={40}
                    disabled={creatingSticker}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={creatingSticker || !newStickerFile}
                  >
                    {creatingSticker ? 'Salvando...' : 'Salvar figurinha'}
                  </Button>
                </div>
              </form>
            ) : null}

            {confirmDeleteSticker ? (
              <div className="voxa-sticker-delete-confirm" role="alertdialog" aria-label="Confirmar exclusão de figurinha">
                <span className="voxa-sticker-delete-confirm__text">
                  Excluir “{confirmDeleteSticker.label}”?
                </span>
                <div className="voxa-sticker-delete-confirm__btns">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setConfirmDeleteSticker(null)}
                    disabled={deletingStickerId !== null}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => void handleConfirmDeleteSticker()}
                    disabled={deletingStickerId !== null}
                  >
                    {deletingStickerId ? 'Excluindo...' : 'Confirmar exclusão'}
                  </Button>
                </div>
              </div>
            ) : null}

            {stickersLoading ? (
              <Spinner label="Carregando figurinhas..." />
            ) : (
              <>
                {customStickers.length > 0 ? (
                  <div className="voxa-sticker-grid" aria-label="Minhas figurinhas">
                    {customStickers.map((sticker) => (
                      <div key={sticker.id} className="voxa-sticker-cell">
                        <button
                          type="button"
                          className="voxa-sticker-cell__send"
                          onClick={() => void onSelectSticker(sticker)}
                          disabled={busy}
                          aria-label={`Enviar figurinha ${sticker.label}`}
                          title={sticker.label}
                        >
                          <img src={resolveServerAssetUrl(sticker.url)} alt={sticker.label} loading="lazy" referrerPolicy="no-referrer" />
                        </button>
                        <button
                          type="button"
                          className="voxa-sticker-cell__delete"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteSticker(sticker);
                          }}
                          disabled={busy}
                          aria-label={`Excluir figurinha ${sticker.label}`}
                          title={`Excluir figurinha ${sticker.label}`}
                        >
                          <IconTrash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="voxa-media-hint">
                    Você ainda não salvou figurinhas próprias.
                  </p>
                )}

                <div className="voxa-media-section-head voxa-media-section-head--spaced">
                  <span className="voxa-media-section-title">
                    Pacote oficial Zunir
                  </span>
                </div>

                {officialStickers.length > 0 ? (
                  <div className="voxa-sticker-grid" aria-label="Pacote oficial Zunir">
                    {officialStickers.map((sticker) => (
                      <div key={sticker.id} className="voxa-sticker-cell">
                        <button
                          type="button"
                          className="voxa-sticker-cell__send"
                          onClick={() => void onSelectSticker(sticker)}
                          disabled={busy}
                          aria-label={`Enviar figurinha ${sticker.label}`}
                          title={sticker.label}
                        >
                          <img src={resolveServerAssetUrl(sticker.url)} alt={sticker.label} loading="lazy" referrerPolicy="no-referrer" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="voxa-media-hint">Nenhuma figurinha oficial disponível.</p>
                )}
              </>
            )}
          </div>
        ) : (
          <>
            <div className="voxa-gif-search-wrap">
              <div className="voxa-dm-search-pill">
                <span className="voxa-dm-search-pill__icon" aria-hidden="true">
                  <IconSearch size={15} />
                </span>
                <input
                  type="search"
                  className="voxa-dm-search-pill__input"
                  value={gifQuery}
                  onChange={(e) => setGifQuery(e.target.value)}
                  placeholder="Buscar GIFs..."
                  aria-label="Buscar GIFs"
                />
              </div>
            </div>

            <div className="voxa-media-popover__body">
              {gifsLoading ? (
                <Spinner label="Buscando GIFs..." />
              ) : gifs.length === 0 ? (
                <p className="voxa-media-hint">
                  {gifQuery.trim().length > 0
                    ? `Nenhum GIF encontrado para “${gifQuery.trim()}”.`
                    : 'Nenhum GIF em alta encontrado.'}
                </p>
              ) : (
                <div className="voxa-gif-grid" aria-label="Resultados de GIFs">
                  {gifs.map((gif) => (
                    <button
                      key={gif.id}
                      type="button"
                      className="voxa-gif-tile"
                      onClick={() => void onSelectGif(gif)}
                      disabled={busy}
                      aria-label={`Enviar GIF ${gif.title}`}
                      title={gif.title}
                    >
                      <img
                        src={resolveServerAssetUrl(gif.previewUrl || gif.url)}
                        alt={gif.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                      <span className="voxa-gif-badge">GIF</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="voxa-media-popover__footer">
              <input
                ref={gifUploadInputRef}
                type="file"
                accept="image/gif,.gif"
                className="voxa-sr-only"
                aria-label="Selecionar arquivo GIF do computador"
                onChange={handleGifUploadPick}
              />
              <button
                type="button"
                className="voxa-gif-upload-btn"
                onClick={() => gifUploadInputRef.current?.click()}
                disabled={busy}
              >
                <IconUpload size={14} />
                <span>Enviar arquivo .gif</span>
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
