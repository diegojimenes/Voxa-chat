import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MESSAGING_WS_EVENTS,
  messageContentSchema,
  type ChannelMessageDto,
  type GifItemDto,
  type MessageAttachmentDto,
  type MessageAttachmentInputDto,
  type StickerDto,
  type WsChannelMessageNewEvent,
  type WsChannelMessageNotifyEvent,
  type WsChannelMessageUpdatedEvent,
} from '@voxa/contracts';
import { ApiError } from '../../../shared/infrastructure/http/api-client';
import { toServerRelativeAssetPath } from '../../../shared/infrastructure/http/server-url';
import {
  socketClient,
  type SocketClient,
} from '../../../shared/infrastructure/realtime/socket-client';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorBanner,
  IconArrowDown,
  IconHash,
  IconEdit3,
  IconMenu,
  IconMessageCircle,
  IconUpload,
  IconUsers,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { useNotifications } from '../../notifications/application/notifications.context';
import { isGroupedWithPrevious } from '../domain/message-grouping';
import {
  chatMediaApi,
  type ChatMediaApi,
} from '../infrastructure/chat-media.api';
import { messagingApi, type MessagingApi } from '../infrastructure/messaging.api';
import {
  ChatComposer,
  type PendingChatFile,
} from './components/ChatComposer';
import { MediaLightboxModal } from './components/MediaLightboxModal';
import { MediaPickerPopover } from './components/MediaPickerPopover';
import { MessageAttachmentView } from './components/MessageAttachmentView';
import { MessageReactions } from './components/MessageReactions';
import {
  uploadPendingChatAttachment,
  useChatDropzone,
} from './components/useChatMediaHandlers';
import './messaging.css';

export interface ChannelChatPanelProps {
  channelId: string;
  channelName: string;
  groupId?: string;
  membersCount?: number;
  membersOpen?: boolean;
  onToggleMembers?: () => void;
  onOpenSidebar?: () => void;
  api?: MessagingApi;
  mediaApi?: ChatMediaApi;
  socket?: SocketClient;
}

const NEAR_BOTTOM_THRESHOLD_PX = 80;
const NEW_MESSAGE_HIGHLIGHT_MS = 2600;

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function mergeChronological(
  existing: ChannelMessageDto[],
  incoming: ChannelMessageDto[],
): ChannelMessageDto[] {
  const byId = new Map<string, ChannelMessageDto>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return Array.from(byId.values()).sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id.localeCompare(b.id)
      : a.createdAt.localeCompare(b.createdAt),
  );
}

export function ChannelChatPanel({
  channelId,
  channelName,
  groupId,
  membersCount,
  membersOpen = false,
  onToggleMembers,
  onOpenSidebar,
  api = messagingApi,
  mediaApi = chatMediaApi,
  socket = socketClient,
}: ChannelChatPanelProps) {
  const { user: currentUser } = useAuth();
  const { setActiveChat } = useNotifications();

  const [messages, setMessages] = useState<ChannelMessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingNewCount, setPendingNewCount] = useState(0);
  const [highlightedIds, setHighlightedIds] = useState<Record<string, true>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    attachment: MessageAttachmentDto;
    caption: string | null;
  } | null>(null);

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    try {
      const result = await api.toggleChannelReaction(channelId, messageId, emoji);
      setMessages((current) => current.map((message) =>
        message.id === messageId ? { ...message, reactions: result.reactions } : message,
      ));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nao foi possivel reagir a mensagem.');
    }
  };

  const handleEditMessage = useCallback(async (messageId: string) => {
    const parsed = messageContentSchema.safeParse(editingDraft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Digite uma mensagem antes de salvar.');
      return;
    }
    setEditing(true);
    setError(null);
    try {
      let updated: ChannelMessageDto;
      if (socket.isConnected()) {
        const ack = await socket.emitWithAck<{ message: ChannelMessageDto }>(
          MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_EDIT,
          { channelId, messageId, content: parsed.data, clientTempId: `edit-${Date.now()}` },
        );
        if (!ack.ok) {
          setError(ack.error.message);
          return;
        }
        updated = ack.data.message;
      } else {
        updated = (await api.editChannelMessage(channelId, messageId, parsed.data)).message;
      }
      setMessages((prev) => mergeChronological(prev, [updated]));
      setEditingMessageId(null);
      setEditingDraft('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nao foi possivel editar a mensagem.');
    } finally {
      setEditing(false);
    }
  }, [api, channelId, editingDraft, socket]);

  const {
    isDraggingFile,
    incomingDropFile,
    enqueueFile,
    dropzoneBind,
  } = useChatDropzone();

  const activeChannelRef = useRef(channelId);
  const currentUserIdRef = useRef(currentUser?.id ?? null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  activeChannelRef.current = channelId;
  currentUserIdRef.current = currentUser?.id ?? null;

  const cleanChannelName = channelName.replace(/^#/, '');

  const markMessageHighlighted = useCallback((messageId: string) => {
    setHighlightedIds((prev) => ({ ...prev, [messageId]: true }));
    const existing = highlightTimersRef.current.get(messageId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      setHighlightedIds((prev) => {
        if (!prev[messageId]) return prev;
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
      highlightTimersRef.current.delete(messageId);
    }, NEW_MESSAGE_HIGHLIGHT_MS);
    highlightTimersRef.current.set(messageId, timer);
  }, []);

  useEffect(() => {
    const timers = highlightTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
    isNearBottomRef.current = true;
    setPendingNewCount(0);
  }, []);

  useEffect(() => {
    setActiveChat({ kind: 'channel', groupId, channelId });
    return () => {
      setActiveChat(null);
    };
  }, [channelId, groupId, setActiveChat]);

  useEffect(() => {
    setPickerOpen(false);
    setLightboxState(null);
  }, [channelId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMessages([]);
    setNextCursor(null);
    setPendingNewCount(0);
    isNearBottomRef.current = true;

    api
      .listChannelMessages(channelId, null, 30)
      .then((page) => {
        if (cancelled) return;
        setMessages((prev) => mergeChronological(prev, page.items));
        setNextCursor(page.nextCursor);
        queueMicrotask(() => {
          if (!cancelled) scrollToBottom();
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Não foi possível carregar as mensagens do canal.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [api, channelId, scrollToBottom]);

  useEffect(() => {
    const subscribe = () => {
      void socket.emitWithAck(MESSAGING_WS_EVENTS.CHANNEL_SUBSCRIBE, { channelId });
    };

    if (socket.isConnected()) {
      subscribe();
    }

    const offConnect = socket.on('connect', subscribe);

    const handleIncomingChannelMessage = (incoming: ChannelMessageDto) => {
      if (incoming.channelId !== activeChannelRef.current) return;

      const isFromOther =
        currentUserIdRef.current !== null &&
        incoming.author.id !== currentUserIdRef.current;

      setMessages((prev) => {
        const alreadyExists = prev.some((m) => m.id === incoming.id);
        const next = mergeChronological(prev, [incoming]);
        if (!alreadyExists) {
          if (isFromOther) {
            markMessageHighlighted(incoming.id);
          }
          queueMicrotask(() => {
            if (isNearBottomRef.current || !isFromOther) {
              scrollToBottom();
            } else {
              setPendingNewCount((count) => count + 1);
            }
          });
        }
        return next;
      });
    };

    const offMessage = socket.on<WsChannelMessageNewEvent>(
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NEW,
      (payload) => handleIncomingChannelMessage(payload.message),
    );

    const offNotify = socket.on<WsChannelMessageNotifyEvent>(
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION,
      (payload) => handleIncomingChannelMessage(payload.message),
    );
    const offUpdated = socket.on<WsChannelMessageUpdatedEvent>(
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_UPDATED,
      (payload) => {
        if (payload.message.channelId === activeChannelRef.current) {
          setMessages((prev) => mergeChronological(prev, [payload.message]));
        }
      },
    );

    return () => {
      offConnect();
      offMessage();
      offNotify();
      offUpdated();
      if (socket.isConnected()) {
        void socket.emitWithAck(MESSAGING_WS_EVENTS.CHANNEL_UNSUBSCRIBE, {
          channelId,
        });
      }
    };
  }, [channelId, markMessageHighlighted, scrollToBottom, socket]);

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= NEAR_BOTTOM_THRESHOLD_PX;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setPendingNewCount(0);
    }
  };

  const handleLoadOlder = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await api.listChannelMessages(channelId, nextCursor, 30);
      setMessages((prev) => mergeChronological(prev, page.items));
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível carregar mensagens anteriores.',
      );
    } finally {
      setLoadingMore(false);
    }
  }, [api, channelId, loadingMore, nextCursor]);

  const sendMessagePayload = useCallback(
    async (
      content: string,
      attachment?: MessageAttachmentInputDto,
    ): Promise<boolean> => {
      setSending(true);
      setError(null);
      try {
        if (socket.isConnected()) {
          const payload: {
            channelId: string;
            content: string;
            clientTempId: string;
            attachment?: MessageAttachmentInputDto;
          } = {
            channelId,
            content,
            clientTempId: `tmp-${Date.now()}`,
          };
          if (attachment) {
            payload.attachment = attachment;
          }
          const ack = await socket.emitWithAck<{ message: ChannelMessageDto }>(
            MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_SEND,
            payload,
          );
          if (!ack.ok) {
            setError(ack.error.message);
            return false;
          }
          setMessages((prev) => mergeChronological(prev, [ack.data.message]));
        } else {
          const res = await api.sendChannelMessage(channelId, content, attachment);
          setMessages((prev) => mergeChronological(prev, [res.message]));
        }
        queueMicrotask(() => scrollToBottom());
        return true;
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Não foi possível enviar a mensagem. Tente novamente.',
        );
        return false;
      } finally {
        setSending(false);
      }
    },
    [api, channelId, scrollToBottom, socket],
  );

  const handleComposerSubmit = async ({
    content,
    file,
  }: {
    content: string;
    file: PendingChatFile | null;
  }): Promise<boolean> => {
    if (!file) {
      const parsed = messageContentSchema.safeParse(content);
      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ?? 'Digite uma mensagem antes de enviar.',
        );
        return false;
      }
      const ok = await sendMessagePayload(parsed.data);
      if (ok) setDraft('');
      return ok;
    }

    setSending(true);
    setError(null);
    try {
      const attachment = await uploadPendingChatAttachment(mediaApi, file);
      const ok = await sendMessagePayload(content, attachment);
      if (ok) setDraft('');
      return ok;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível enviar o arquivo. Tente novamente.',
      );
      setSending(false);
      return false;
    }
  };

  const handleSelectSticker = async (sticker: StickerDto) => {
    const ok = await sendMessagePayload('', {
      type: 'STICKER',
      stickerId: sticker.id,
    });
    if (ok) {
      setPickerOpen(false);
    }
  };

  const handleSelectGif = async (gif: GifItemDto) => {
    const ok = await sendMessagePayload('', {
      type: 'GIF',
      url: toServerRelativeAssetPath(gif.url) ?? gif.url,
      label: gif.title.trim().slice(0, 120),
      width: gif.width,
      height: gif.height,
    });
    if (ok) {
      setPickerOpen(false);
    }
  };

  return (
    <section
      className="voxa-chat-panel voxa-glass-reading"
      aria-label={`Chat da conversa ${cleanChannelName}`}
      {...dropzoneBind}
    >
      {isDraggingFile ? (
        <div className="voxa-chat-dropzone" aria-hidden="true">
          <span className="voxa-chat-dropzone__icon">
            <IconUpload size={26} />
          </span>
          <p className="voxa-chat-dropzone__title">
            Solte a imagem ou GIF para anexar
          </p>
          <p className="voxa-chat-dropzone__sub">
            JPG, PNG ou WebP até 5 MB · GIF até 8 MB
          </p>
        </div>
      ) : null}

      <header className="voxa-chat-panel__header">
        <div className="voxa-chat-panel__header-left">
          {onOpenSidebar ? (
            <Button
              variant="secondary"
              size="sm"
              className="voxa-chat-panel__mobile-menu"
              onClick={onOpenSidebar}
              aria-label="Abrir lista de espaços"
            >
              <IconMenu size={15} />
              <span>Espaços</span>
            </Button>
          ) : null}

          <span className="voxa-chat-panel__channel-icon" aria-hidden="true">
            <IconHash size={18} />
          </span>
          <h2 className="voxa-chat-panel__title" aria-label={`#${cleanChannelName}`}>
            {cleanChannelName}
          </h2>
        </div>

        <div className="voxa-chat-panel__header-actions">
          {onToggleMembers ? (
            <Button
              variant={membersOpen ? 'primary' : 'secondary'}
              size="sm"
              onClick={onToggleMembers}
              aria-expanded={membersOpen}
              aria-controls="voxa-members-panel"
            >
              <IconUsers size={15} />
              <span className="voxa-tabular">Membros ({membersCount ?? 0})</span>
            </Button>
          ) : null}
        </div>
      </header>

      <div className="voxa-chat-panel__messages-wrap">
        <div
          ref={messagesContainerRef}
          className="voxa-chat-panel__messages"
          onScroll={handleMessagesScroll}
        >
          {error ? (
            <div style={{ marginBottom: 12 }}>
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            </div>
          ) : null}

          {nextCursor ? (
            <div className="voxa-chat-load-more">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleLoadOlder}
                disabled={loadingMore}
              >
                {loadingMore ? 'Carregando...' : 'Carregar anteriores'}
              </Button>
            </div>
          ) : null}

          {loading ? (
            <Spinner label="Carregando mensagens..." />
          ) : messages.length === 0 ? (
            <EmptyState
              icon={<IconMessageCircle size={24} />}
              title="Nenhuma mensagem por aqui"
              description="Envie a primeira mensagem para começar a conversa neste canal."
            />
          ) : (
            messages.map((msg, index) => {
              const prev = index > 0 ? messages[index - 1] : undefined;
              const grouped = isGroupedWithPrevious(
                prev
                  ? { authorId: prev.author.id, createdAt: prev.createdAt }
                  : undefined,
                { authorId: msg.author.id, createdAt: msg.createdAt },
              );
              const timeStr = formatMessageTime(msg.createdAt);

              return (
                <article
                  key={msg.id}
                  className={`voxa-chat-msg ${
                    grouped ? 'voxa-chat-msg--grouped' : 'voxa-chat-msg--group-start'
                  } ${highlightedIds[msg.id] ? 'voxa-chat-msg--new' : ''}`.trim()}
                >
                  {grouped ? (
                    <time
                      className="voxa-chat-msg__hover-time"
                      dateTime={msg.createdAt}
                      aria-label={`${msg.author.displayName} às ${timeStr}`}
                    >
                      {timeStr}
                    </time>
                  ) : (
                    <Avatar
                      displayName={msg.author.displayName}
                      avatarUrl={msg.author.avatarUrl}
                      size={36}
                    />
                  )}

                  <div className="voxa-chat-msg__body">
                    {!grouped ? (
                      <div className="voxa-chat-msg__meta">
                        <span className="voxa-chat-msg__author">
                          {msg.author.displayName}
                        </span>
                        <span className="voxa-chat-msg__handle">
                          @{msg.author.username}
                        </span>
                        <time className="voxa-chat-msg__time" dateTime={msg.createdAt}>
                          {timeStr}
                        </time>
                        {currentUser?.id === msg.author.id && msg.content.trim() ? (
                          <button
                            type="button"
                            className="voxa-chat-msg__edit"
                            aria-label="Editar mensagem"
                            onClick={() => {
                              setEditingMessageId(msg.id);
                              setEditingDraft(msg.content);
                            }}
                          >
                            <IconEdit3 size={13} />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                    {editingMessageId === msg.id ? (
                      <form
                        className="voxa-chat-msg__edit-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void handleEditMessage(msg.id);
                        }}
                      >
                        <textarea
                          value={editingDraft}
                          maxLength={2000}
                          aria-label="Editar mensagem"
                          onChange={(event) => setEditingDraft(event.target.value)}
                          disabled={editing}
                        />
                        <div>
                          <Button type="submit" size="sm" disabled={editing}>Salvar</Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setEditingMessageId(null)}>Cancelar</Button>
                        </div>
                      </form>
                    ) : msg.content.trim().length > 0 ? (
                      <p className="voxa-chat-msg__text">
                        {msg.content}
                        {msg.editedAt ? <span className="voxa-chat-msg__edited"> (editada)</span> : null}
                      </p>
                    ) : null}
                    {msg.attachment ? (
                      <MessageAttachmentView
                        attachment={msg.attachment}
                        onOpenLightbox={(att) =>
                          setLightboxState({
                            attachment: att,
                            caption: msg.content.trim() || att.label,
                          })
                        }
                      />
                    ) : null}
                    <MessageReactions
                      reactions={msg.reactions}
                      onToggle={(emoji) => void handleToggleReaction(msg.id, emoji)}
                    />
                  </div>
                </article>
              );
            })
          )}
        </div>

        {pendingNewCount > 0 ? (
          <button
            type="button"
            className="voxa-chat-new-pill"
            onClick={scrollToBottom}
          >
            <IconArrowDown size={14} />
            <span>
              {pendingNewCount === 1
                ? 'Novas mensagens'
                : `Novas mensagens (${pendingNewCount})`}
            </span>
          </button>
        ) : null}
      </div>

      <ChatComposer
        draft={draft}
        onDraftChange={setDraft}
        placeholder={`Mensagem em #${cleanChannelName}`}
        inputAriaLabel={`Enviar mensagem em #${cleanChannelName}`}
        sending={sending}
        pickerOpen={pickerOpen}
        onTogglePicker={() => setPickerOpen((prev) => !prev)}
        onValidationError={setError}
        onSubmit={handleComposerSubmit}
        incomingDropFile={incomingDropFile}
        renderPicker={(triggerRef) => (
          <MediaPickerPopover
            open={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onSelectSticker={handleSelectSticker}
            onSelectGif={handleSelectGif}
            onUploadGifFile={enqueueFile}
            api={mediaApi}
            busy={sending}
            triggerRef={triggerRef}
          />
        )}
      />

      <MediaLightboxModal
        attachment={lightboxState?.attachment ?? null}
        caption={lightboxState?.caption ?? null}
        onClose={() => setLightboxState(null)}
      />
    </section>
  );
}
