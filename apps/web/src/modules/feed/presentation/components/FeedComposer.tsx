import {
  ALLOWED_MEDIA_MIME_TYPES,
  FEED_POST_MAX_LENGTH,
  MAX_MEDIA_SIZE_BYTES,
} from '@voxa/contracts';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { ApiError } from '../../../../shared/infrastructure/http/api-client';
import {
  Avatar,
  Button,
  IconExternalLink,
  IconImage,
  IconLink,
  IconX,
  Spinner,
} from '../../../../shared/ui';
import type { UserDto } from '../../../auth/domain/auth.types';
import type { PostDto, PostEmbedDto } from '../../domain/feed.types';
import type { FeedApi } from '../../infrastructure/feed.api';

const URL_EXTRACT_REGEX = /(https?:\/\/[^\s]+)/i;

function toSafeBlobUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'blob:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export interface FeedComposerProps {
  api: FeedApi;
  currentUser: UserDto | null;
  onPostCreated: (post: PostDto) => void;
  onError: (message: string | null) => void;
}

export function FeedComposer({
  api,
  currentUser,
  onPostCreated,
  onError,
}: FeedComposerProps) {
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [manualLinkUrl, setManualLinkUrl] = useState('');
  const [dismissedUrl, setDismissedUrl] = useState<string | null>(null);
  const [linkPreview, setLinkPreview] = useState<PostEmbedDto | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = toSafeBlobUrl(URL.createObjectURL(selectedFile));
    setPreviewUrl(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const detectedUrl = (() => {
    const manual = manualLinkUrl.trim();
    if (/^https?:\/\/[^\s]+$/i.test(manual)) return manual;
    const match = content.match(URL_EXTRACT_REGEX);
    return match ? match[1]! : null;
  })();

  useEffect(() => {
    if (!detectedUrl || detectedUrl === dismissedUrl || selectedFile) {
      if (!detectedUrl || selectedFile) {
        setLinkPreview(null);
        setLoadingPreview(false);
      }
      return;
    }

    if (typeof api.previewLink !== 'function') return;

    const controller = new AbortController();
    setLoadingPreview(true);
    const timer = window.setTimeout(() => {
      api
        .previewLink(detectedUrl, controller.signal)
        .then((res) => {
          setLinkPreview(res.embed);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setLinkPreview(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoadingPreview(false);
          }
        });
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, detectedUrl, dismissedUrl, selectedFile]);

  const clearSelectedFile = useCallback(() => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    onError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      clearSelectedFile();
      return;
    }

    if (
      !ALLOWED_MEDIA_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_MEDIA_MIME_TYPES)[number],
      )
    ) {
      onError('Formato não suportado. Escolha uma imagem JPG, PNG ou WebP.');
      clearSelectedFile();
      return;
    }

    if (file.size === 0) {
      onError('O arquivo selecionado está vazio.');
      clearSelectedFile();
      return;
    }

    if (file.size > MAX_MEDIA_SIZE_BYTES) {
      onError('A imagem ultrapassa o limite máximo de 5 MB.');
      clearSelectedFile();
      return;
    }

    setSelectedFile(file);
  };

  const handlePublish = async (event: FormEvent) => {
    event.preventDefault();
    onError(null);

    const trimmed = content.trim();
    const activeLinkUrl =
      !selectedFile && detectedUrl && detectedUrl !== dismissedUrl
        ? linkPreview?.url ?? detectedUrl
        : undefined;

    if (!trimmed && !selectedFile && !activeLinkUrl) {
      onError('Escreva um texto, cole um link ou anexe uma imagem para publicar.');
      return;
    }

    if (trimmed.length > FEED_POST_MAX_LENGTH) {
      onError(
        `O texto do post deve ter no máximo ${FEED_POST_MAX_LENGTH} caracteres.`,
      );
      return;
    }

    setPublishing(true);
    try {
      let mediaKey: string | undefined;
      if (selectedFile) {
        const uploaded = await api.uploadMedia(selectedFile);
        mediaKey = uploaded.mediaKey;
      }

      const res = await api.createPost({
        ...(trimmed ? { content: trimmed } : {}),
        ...(mediaKey ? { mediaKey } : {}),
        ...(activeLinkUrl ? { linkUrl: activeLinkUrl } : {}),
      });

      onPostCreated(res.post);
      setContent('');
      setManualLinkUrl('');
      setLinkInputOpen(false);
      setLinkPreview(null);
      setDismissedUrl(null);
      clearSelectedFile();
    } catch (err) {
      onError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível publicar no feed.',
      );
    } finally {
      setPublishing(false);
    }
  };

  const counterWarning = content.length >= 850;

  return (
    <form
      className="voxa-feed-composer voxa-glass-reading"
      onSubmit={(e) => {
        void handlePublish(e);
      }}
    >
      <div className="voxa-feed-composer__row">
        {currentUser ? (
          <Avatar
            displayName={currentUser.displayName}
            avatarUrl={currentUser.avatarUrl}
            size={38}
          />
        ) : null}
        <textarea
          className="voxa-feed-textarea"
          aria-label="Novo post no feed"
          placeholder="No que você está pensando? Cole um link ou adicione uma foto…"
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            if (dismissedUrl && !e.target.value.includes(dismissedUrl)) {
              setDismissedUrl(null);
            }
          }}
          maxLength={FEED_POST_MAX_LENGTH}
          disabled={publishing}
        />
      </div>

      {linkInputOpen && !selectedFile ? (
        <div className="voxa-feed-link-input-row">
          <IconLink size={14} className="voxa-feed-link-input-row__icon" />
          <input
            type="url"
            className="voxa-feed-link-input"
            value={manualLinkUrl}
            onChange={(e) => {
              setManualLinkUrl(e.target.value);
              setDismissedUrl(null);
            }}
            placeholder="Cole um link (YouTube, Spotify, Reddit ou site)..."
            aria-label="URL do link"
            disabled={publishing}
          />
          <button
            type="button"
            className="voxa-feed-link-input-row__close"
            onClick={() => {
              setManualLinkUrl('');
              setLinkInputOpen(false);
            }}
            aria-label="Fechar campo de link"
          >
            <IconX size={14} />
          </button>
        </div>
      ) : null}

      {previewUrl && previewUrl.startsWith('blob:') ? (
        <div className="voxa-feed-preview">
          <img
            src={previewUrl}
            alt="Prévia da imagem selecionada"
            className="voxa-feed-preview__img"
          />
          <button
            type="button"
            className="voxa-feed-preview__remove"
            onClick={clearSelectedFile}
            aria-label="Remover imagem"
            title="Remover imagem"
          >
            <IconX size={15} />
          </button>
        </div>
      ) : null}

      {!selectedFile && loadingPreview ? (
        <div className="voxa-feed-link-loading" role="status">
          <Spinner label="Carregando prévia do link…" />
        </div>
      ) : null}

      {!selectedFile && linkPreview ? (
        <div className="voxa-feed-link-preview">
          {linkPreview.imageUrl ? (
            <img
              src={linkPreview.imageUrl}
              alt=""
              className="voxa-feed-link-preview__thumb"
            />
          ) : null}
          <div className="voxa-feed-link-preview__meta">
            <span className="voxa-feed-link-preview__site">
              <IconExternalLink size={12} />
              <span>{linkPreview.siteName || linkPreview.provider}</span>
            </span>
            <strong className="voxa-feed-link-preview__title">
              {linkPreview.title || linkPreview.url}
            </strong>
            {linkPreview.description ? (
              <span className="voxa-feed-link-preview__desc">
                {linkPreview.description}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className="voxa-feed-link-preview__remove"
            onClick={() => {
              setDismissedUrl(detectedUrl);
              setLinkPreview(null);
            }}
            aria-label="Remover prévia do link"
            title="Remover prévia do link"
          >
            <IconX size={14} />
          </button>
        </div>
      ) : null}

      <div className="voxa-feed-composer__bar">
        <div className="voxa-feed-composer__tools">
          <label htmlFor="feed-image-upload" className="voxa-feed-upload-btn">
            <IconImage size={15} />
            <span>Adicionar imagem</span>
          </label>
          <input
            id="feed-image-upload"
            ref={fileInputRef}
            type="file"
            className="voxa-sr-only"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={publishing}
          />

          <button
            type="button"
            className={`voxa-feed-tool-btn ${
              linkInputOpen ? 'voxa-feed-tool-btn--active' : ''
            }`.trim()}
            onClick={() => setLinkInputOpen((prev) => !prev)}
            disabled={publishing || Boolean(selectedFile)}
          >
            <IconLink size={15} />
            <span>Link</span>
          </button>
        </div>

        <div className="voxa-feed-composer__submit">
          <span
            className={`voxa-feed-counter voxa-tabular ${
              counterWarning ? 'voxa-feed-counter--warn' : ''
            }`.trim()}
          >
            {content.length}/{FEED_POST_MAX_LENGTH}
          </span>
          <Button type="submit" size="sm" disabled={publishing}>
            {publishing ? 'Publicando...' : 'Publicar'}
          </Button>
        </div>
      </div>
    </form>
  );
}
