import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  CONNECTION_WS_EVENTS,
  formatChatMessagePreview,
  MESSAGING_WS_EVENTS,
  PRESENCE_WS_EVENTS,
  messageContentSchema,
  type DirectConversationDto,
  type DirectMessageDto,
  type GifItemDto,
  type MessageAttachmentDto,
  type MessageAttachmentInputDto,
  type PresenceUpdateEventDto,
  type PublicUserDto,
  type StickerDto,
  type WsConnectionUpdatedEvent,
  type WsDirectMessageNewEvent,
  type WsDirectMessageUpdatedEvent,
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
  IconArrowLeft,
  IconCheck,
  IconClock,
  IconEdit3,
  IconLink2,
  IconMessageCircle,
  IconSearch,
  IconUpload,
  IconX,
  Spinner,
} from '../../../shared/ui';
import { useAuth } from '../../auth/application/auth.context';
import { useNotifications } from '../../notifications/application/notifications.context';
import { profileApi, type ProfileApi } from '../../profile/infrastructure/profile.api';
import { isGroupedWithPrevious } from '../domain/message-grouping';
import { chatMediaApi, type ChatMediaApi } from '../infrastructure/chat-media.api';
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

export interface DirectMessagesPageProps {
  api?: MessagingApi;
  mediaApi?: ChatMediaApi;
  connectionsApi?: ProfileApi;
  socket?: SocketClient;
}

const NEAR_BOTTOM_THRESHOLD_PX = 80;
const NEW_MESSAGE_HIGHLIGHT_MS = 2600;

function mergeDmChronological(
  existing: DirectMessageDto[],
  incoming: DirectMessageDto[],
): DirectMessageDto[] {
  const byId = new Map<string, DirectMessageDto>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return Array.from(byId.values()).sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id.localeCompare(b.id)
      : a.createdAt.localeCompare(b.createdAt),
  );
}

function sortConversationsByLatest(
  list: DirectConversationDto[],
): DirectConversationDto[] {
  return [...list].sort((a, b) =>
    b.lastMessageAt === a.lastMessageAt
      ? b.id.localeCompare(a.id)
      : b.lastMessageAt.localeCompare(a.lastMessageAt),
  );
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function DirectMessagesPage({
  api = messagingApi,
  mediaApi = chatMediaApi,
  connectionsApi = profileApi,
  socket = socketClient,
}: DirectMessagesPageProps) {
  const { user: currentUser, searchUsers } = useAuth();
  const { unread, setActiveChat, clearConversationUnread } = useNotifications();
  const navigate = useNavigate();
  const { conversationId: routeConversationId } = useParams<{
    conversationId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetUserIdParam = searchParams.get('userId');

  const [conversations, setConversations] = useState<DirectConversationDto[]>([]);
  const [dmTab, setDmTab] = useState<'conversations' | 'requests'>('conversations');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    routeConversationId ?? null,
  );
  const [mobileThreadOpen, setMobileThreadOpen] = useState<boolean>(
    Boolean(routeConversationId || targetUserIdParam),
  );
  const [messages, setMessages] = useState<DirectMessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUserDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNewCount, setPendingNewCount] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    attachment: MessageAttachmentDto;
    caption: string | null;
  } | null>(null);

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!activeConversationId) return;
    try {
      const result = await api.toggleDirectReaction(activeConversationId, messageId, emoji);
      setMessages((current) => current.map((message) =>
        message.id === messageId ? { ...message, reactions: result.reactions } : message,
      ));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nao foi possivel reagir a mensagem.');
    }
  };

  const handleEditMessage = useCallback(async (messageId: string) => {
    if (!activeConversationId) return;
    const parsed = messageContentSchema.safeParse(editingDraft);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Digite uma mensagem antes de salvar.');
      return;
    }
    setEditing(true);
    setError(null);
    try {
      let updated: DirectMessageDto;
      if (socket.isConnected()) {
        const ack = await socket.emitWithAck<{ message: DirectMessageDto }>(
          MESSAGING_WS_EVENTS.DM_MESSAGE_EDIT,
          {
            conversationId: activeConversationId,
            messageId,
            content: parsed.data,
            clientTempId: `edit-${Date.now()}`,
          },
        );
        if (!ack.ok) {
          setError(ack.error.message);
          return;
        }
        updated = ack.data.message;
      } else {
        updated = (await api.editDirectMessage(activeConversationId, messageId, parsed.data)).message;
      }
      setMessages((prev) => mergeDmChronological(prev, [updated]));
      setConversations((prev) => sortConversationsByLatest(prev.map((conversation) =>
        conversation.id === updated.conversationId
          ? {
              ...conversation,
              lastMessage: conversation.lastMessage
                ? { ...conversation.lastMessage, content: updated.content, previewText: formatChatMessagePreview(updated.content, updated.attachment), editedAt: updated.editedAt }
                : conversation.lastMessage,
            }
          : conversation,
      )));
      setEditingMessageId(null);
      setEditingDraft('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nao foi possivel editar a mensagem.');
    } finally {
      setEditing(false);
    }
  }, [activeConversationId, api, editingDraft, socket]);
  const {
    isDraggingFile,
    incomingDropFile,
    enqueueFile,
    dropzoneBind,
  } = useChatDropzone();
  const [highlightedIds, setHighlightedIds] = useState<Record<string, true>>({});

  const activeConvRef = useRef(activeConversationId);
  const currentUserIdRef = useRef(currentUser?.id ?? null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  activeConvRef.current = activeConversationId;
  currentUserIdRef.current = currentUser?.id ?? null;

  const scrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isNearBottomRef.current = true;
    setPendingNewCount(0);
  }, []);

  const markMessageHighlighted = useCallback((messageId: string) => {
    setHighlightedIds((prev) => ({ ...prev, [messageId]: true }));
    const existing = highlightTimersRef.current.get(messageId);
    if (existing) {
      clearTimeout(existing);
    }
    const timer = setTimeout(() => {
      highlightTimersRef.current.delete(messageId);
      setHighlightedIds((prev) => {
        if (!prev[messageId]) return prev;
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
    }, NEW_MESSAGE_HIGHLIGHT_MS);
    highlightTimersRef.current.set(messageId, timer);
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of highlightTimersRef.current.values()) {
        clearTimeout(timer);
      }
      highlightTimersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (routeConversationId) {
      setActiveConversationId(routeConversationId);
      setMobileThreadOpen(true);
    }
  }, [routeConversationId]);

  useEffect(() => {
    if (activeConversationId) {
      setActiveChat({ kind: 'dm', conversationId: activeConversationId });
    } else {
      setActiveChat(null);
    }
    return () => {
      setActiveChat(null);
    };
  }, [activeConversationId, setActiveChat]);

  const loadConversations = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.listDirectConversations();
      const sorted = sortConversationsByLatest(res.items);
      setConversations(sorted);
      if (!activeConvRef.current && sorted.length > 0 && !targetUserIdParam) {
        setActiveConversationId(sorted[0]!.id);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      }
    } finally {
      setLoadingList(false);
    }
  }, [api, targetUserIdParam]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!targetUserIdParam) return;
    let cancelled = false;

    api
      .openDirectConversation(targetUserIdParam)
      .then((res) => {
        if (cancelled) return;
        setConversations((prev) => {
          const filtered = prev.filter((c) => c.id !== res.conversation.id);
          return sortConversationsByLatest([res.conversation, ...filtered]);
        });
        setActiveConversationId(res.conversation.id);
        setMobileThreadOpen(true);
        setSearchParams({}, { replace: true });
        navigate(`/dms/${res.conversation.id}`, { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Não foi possível abrir a conversa privada.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [api, navigate, setSearchParams, targetUserIdParam]);

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      setNextCursor(null);
      setPendingNewCount(0);
      setHighlightedIds({});
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setMessages([]);
    setNextCursor(null);
    setPendingNewCount(0);
    setHighlightedIds({});
    isNearBottomRef.current = true;

    api
      .listDirectMessages(activeConversationId, null, 30)
      .then((page) => {
        if (cancelled) return;
        setMessages((prev) => mergeDmChronological(prev, page.items));
        setNextCursor(page.nextCursor);
        queueMicrotask(() => {
          if (!cancelled) scrollToBottom();
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeConversationId, api, scrollToBottom]);

  useEffect(() => {
    const offDm = socket.on<WsDirectMessageNewEvent>(
      MESSAGING_WS_EVENTS.DM_MESSAGE_NEW,
      (payload) => {
        const msg = payload.message;
        if (msg.conversationId === activeConvRef.current) {
          let wasAdded = false;
          setMessages((prev) => {
            if (prev.some((item) => item.id === msg.id)) {
              return prev;
            }
            wasAdded = true;
            return mergeDmChronological(prev, [msg]);
          });

          const isFromOther =
            Boolean(currentUserIdRef.current) &&
            msg.sender.id !== currentUserIdRef.current;

          queueMicrotask(() => {
            if (!wasAdded) return;
            if (isFromOther) {
              markMessageHighlighted(msg.id);
            }
            if (isNearBottomRef.current || !isFromOther) {
              scrollToBottom();
            } else {
              setPendingNewCount((count) => count + 1);
            }
          });
        }

        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === msg.conversationId);
          if (idx === -1) {
            void loadConversations();
            return prev;
          }
          const updated = prev.map((c) =>
            c.id === msg.conversationId
              ? {
                  ...c,
                  lastMessage: {
                    id: msg.id,
                    senderId: msg.sender.id,
                    content: msg.content,
                    attachmentType: msg.attachment?.type ?? null,
                    previewText: formatChatMessagePreview(msg.content, msg.attachment),
                    createdAt: msg.createdAt,
                  },
                  lastMessageAt: msg.createdAt,
                }
              : c,
          );
          return sortConversationsByLatest(updated);
        });
      },
    );

    const offPresence = socket.on<PresenceUpdateEventDto>(
      PRESENCE_WS_EVENTS.UPDATE,
      (evt) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.peer.id === evt.userId
              ? { ...c, peer: { ...c.peer, online: evt.online } }
              : c,
          ),
        );
      },
    );

    const offUpdated = socket.on<WsDirectMessageUpdatedEvent>(
      MESSAGING_WS_EVENTS.DM_MESSAGE_UPDATED,
      (payload) => {
        const msg = payload.message;
        if (msg.conversationId === activeConvRef.current) {
          setMessages((prev) => mergeDmChronological(prev, [msg]));
        }
        setConversations((prev) => sortConversationsByLatest(prev.map((conversation) =>
          conversation.id === msg.conversationId && conversation.lastMessage
            ? {
                ...conversation,
                lastMessage: {
                  ...conversation.lastMessage,
                  content: msg.content,
                  previewText: formatChatMessagePreview(msg.content, msg.attachment),
                  editedAt: msg.editedAt,
                },
              }
            : conversation,
        )));
      },
    );

    return () => {
      offDm();
      offPresence();
      offUpdated();
    };
  }, [loadConversations, markMessageHighlighted, scrollToBottom, socket]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      setHasSearched(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setHasSearched(false);
    const timer = window.setTimeout(() => {
      searchUsers(trimmed, 10)
        .then((items) => {
          if (!cancelled) {
            setSearchResults(Array.isArray(items) ? items : []);
            setHasSearched(true);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchResults([]);
            setHasSearched(true);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchUsers]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [activeConversationId, conversations],
  );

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

  const handleOpenPeer = async (peerId: string) => {
    setError(null);
    try {
      const res = await api.openDirectConversation(peerId);
      setConversations((prev) => {
        const filtered = prev.filter((c) => c.id !== res.conversation.id);
        return sortConversationsByLatest([res.conversation, ...filtered]);
      });
      setActiveConversationId(res.conversation.id);
      setMobileThreadOpen(true);
      clearConversationUnread(res.conversation.id);
      setSearchQuery('');
      setSearchResults([]);
      setHasSearched(false);
      navigate(`/dms/${res.conversation.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível iniciar a conversa.',
      );
    }
  };

  const handleLoadOlder = async () => {
    if (!activeConversationId || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.listDirectMessages(
        activeConversationId,
        nextCursor,
        30,
      );
      setMessages((prev) => mergeDmChronological(prev, page.items));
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
  };

  const sendDirectPayload = useCallback(
    async (
      content: string,
      attachment?: MessageAttachmentInputDto,
    ): Promise<boolean> => {
      if (!activeConversationId) return false;

      setSending(true);
      setError(null);
      try {
        let sentMsg: DirectMessageDto;
        if (socket.isConnected()) {
          const payload: {
            conversationId: string;
            content: string;
            clientTempId: string;
            attachment?: MessageAttachmentInputDto;
          } = {
            conversationId: activeConversationId,
            content,
            clientTempId: `dm-tmp-${Date.now()}`,
          };
          if (attachment) {
            payload.attachment = attachment;
          }
          const ack = await socket.emitWithAck<{ message: DirectMessageDto }>(
            MESSAGING_WS_EVENTS.DM_MESSAGE_SEND,
            payload,
          );
          if (!ack.ok) {
            setError(ack.error.message);
            return false;
          }
          sentMsg = ack.data.message;
        } else {
          const res = await api.sendDirectMessage(
            activeConversationId,
            content,
            attachment,
          );
          sentMsg = res.message;
        }

        setMessages((prev) => mergeDmChronological(prev, [sentMsg]));
        setConversations((prev) =>
          sortConversationsByLatest(
            prev.map((c) => {
              if (c.id !== activeConversationId) return c;
              const becamePending = c.connectionStatus === 'NONE';
              return {
                ...c,
                ...(becamePending
                  ? {
                      connectionStatus: 'PENDING_SENT' as const,
                      canSendMessage: false,
                      dmBlockReason: 'PENDING_ACCEPTANCE' as const,
                    }
                  : {}),
                lastMessage: {
                  id: sentMsg.id,
                  senderId: sentMsg.sender.id,
                  content: sentMsg.content,
                  attachmentType: sentMsg.attachment?.type ?? null,
                  previewText: formatChatMessagePreview(
                    sentMsg.content,
                    sentMsg.attachment,
                  ),
                  createdAt: sentMsg.createdAt,
                },
                lastMessageAt: sentMsg.createdAt,
              };
            }),
          ),
        );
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
    [activeConversationId, api, scrollToBottom, socket],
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
      const ok = await sendDirectPayload(parsed.data);
      if (ok) setDraft('');
      return ok;
    }

    setSending(true);
    setError(null);
    try {
      const attachment = await uploadPendingChatAttachment(mediaApi, file);
      const ok = await sendDirectPayload(content, attachment);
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
    const ok = await sendDirectPayload('', {
      type: 'STICKER',
      stickerId: sticker.id,
    });
    if (ok) {
      setPickerOpen(false);
    }
  };

  const handleSelectGif = async (gif: GifItemDto) => {
    const ok = await sendDirectPayload('', {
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

  useEffect(() => {
    return socket.on<WsConnectionUpdatedEvent>(
      CONNECTION_WS_EVENTS.UPDATED,
      (evt) => {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.peer.id !== evt.peerUserId) return c;
            const dmBlockReason =
              evt.viewerStatus === 'PENDING_SENT'
                ? 'PENDING_ACCEPTANCE'
                : evt.viewerStatus === 'PENDING_RECEIVED'
                  ? 'NEED_ACCEPTANCE_TO_REPLY'
                  : null;
            return {
              ...c,
              connectionStatus: evt.viewerStatus,
              connectionId: evt.connectionId,
              connectionSource: evt.source,
              canSendMessage:
                evt.viewerStatus === 'CONNECTED' || evt.viewerStatus === 'NONE',
              dmBlockReason,
            };
          }),
        );
        if (evt.viewerStatus === 'CONNECTED') {
          setDmTab('conversations');
        }
      },
    );
  }, [socket]);

  const handleAcceptDmRequest = async () => {
    if (!activeConversation?.connectionId || decisionBusy) return;
    setDecisionBusy(true);
    setError(null);
    try {
      const res = await connectionsApi.acceptConnection(
        activeConversation.connectionId,
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? {
                ...c,
                connectionStatus: res.connection.viewerStatus,
                connectionId: res.connection.id,
                connectionSource: res.connection.source,
                canSendMessage: true,
                dmBlockReason: null,
              }
            : c,
        ),
      );
      setDmTab('conversations');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível aceitar o pedido de conexão.',
      );
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleDeclineDmRequest = async () => {
    if (!activeConversation?.connectionId || decisionBusy) return;
    setDecisionBusy(true);
    setError(null);
    try {
      await connectionsApi.declineConnection(activeConversation.connectionId);
      setConversations((prev) =>
        prev.filter((c) => c.id !== activeConversation.id),
      );
      setActiveConversationId(null);
      setMobileThreadOpen(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível recusar o pedido de conexão.',
      );
    } finally {
      setDecisionBusy(false);
    }
  };

  const isRequestConversation = (conv: DirectConversationDto) =>
    conv.connectionStatus === 'PENDING_SENT' ||
    conv.connectionStatus === 'PENDING_RECEIVED' ||
    conv.dmBlockReason === 'PENDING_ACCEPTANCE' ||
    conv.dmBlockReason === 'NEED_ACCEPTANCE_TO_REPLY';

  const acceptedConversations = useMemo(
    () => conversations.filter((c) => !isRequestConversation(c)),
    [conversations],
  );

  const requestConversations = useMemo(
    () => conversations.filter((c) => isRequestConversation(c)),
    [conversations],
  );

  const incomingRequestsCount = useMemo(
    () =>
      requestConversations.filter(
        (c) =>
          c.connectionStatus === 'PENDING_RECEIVED' ||
          c.dmBlockReason === 'NEED_ACCEPTANCE_TO_REPLY',
      ).length,
    [requestConversations],
  );

  const displayedConversations =
    dmTab === 'requests' ? requestConversations : acceptedConversations;

  const trimmedQuery = searchQuery.trim();
  const safeSearchResults = Array.isArray(searchResults) ? searchResults : [];
  const showEmptySearch =
    trimmedQuery.length >= 2 && !searching && hasSearched && safeSearchResults.length === 0;

  return (
    <div
      className={`voxa-dm-layout ${
        activeConversation && mobileThreadOpen ? 'voxa-dm-layout--thread-open' : ''
      }`.trim()}
    >
      <aside
        className="voxa-dm-sidebar voxa-glass-elevated"
        aria-label="Conversas privadas"
      >
        <div className="voxa-dm-sidebar__head">
          <h1 className="voxa-dm-sidebar__heading" aria-label="Mensagens Diretas">
            Mensagens
          </h1>

          <div className="voxa-dm-search-pill">
            <span className="voxa-dm-search-pill__icon" aria-hidden="true">
              <IconSearch size={16} />
            </span>
            <input
              type="search"
              className="voxa-dm-search-pill__input"
              aria-label="Buscar usuário"
              placeholder="Digite o nome ou @username..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setHasSearched(false);
                }}
                aria-label="Limpar busca"
              >
                <IconX size={14} />
              </Button>
            ) : null}
          </div>

          {searching ? (
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Buscando...
            </span>
          ) : null}

          {safeSearchResults.length > 0 ? (
            <div
              className="voxa-dm-search-results voxa-glass-floating"
              aria-label="Resultados de usuários"
            >
              {safeSearchResults.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  className="voxa-dm-item"
                  onClick={() => void handleOpenPeer(user.id)}
                >
                  <Avatar
                    displayName={user.displayName}
                    avatarUrl={user.avatarUrl}
                    size={30}
                    online={user.online}
                  />
                  <div className="voxa-dm-item__info">
                    <div className="voxa-dm-item__name">{user.displayName}</div>
                    <div className="voxa-dm-item__preview">@{user.username}</div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {showEmptySearch ? (
            <div className="voxa-dm-search-results voxa-glass-floating" role="status">
              <p className="voxa-dm-search-empty">
                Nenhuma pessoa encontrada para "{trimmedQuery}".
              </p>
            </div>
          ) : null}

          <div className="voxa-dm-tabs" role="tablist" aria-label="Filtro de mensagens">
            <button
              type="button"
              role="tab"
              aria-selected={dmTab === 'conversations'}
              className={`voxa-dm-tab ${
                dmTab === 'conversations' ? 'voxa-dm-tab--active' : ''
              }`.trim()}
              onClick={() => setDmTab('conversations')}
            >
              <span>Conversas</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dmTab === 'requests'}
              className={`voxa-dm-tab ${
                dmTab === 'requests' ? 'voxa-dm-tab--active' : ''
              }`.trim()}
              onClick={() => setDmTab('requests')}
            >
              <span>Pedidos</span>
              {incomingRequestsCount > 0 ? (
                <span
                  className="voxa-unread-pill"
                  aria-label={`${incomingRequestsCount} pedidos de mensagem pendentes`}
                >
                  {incomingRequestsCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        <div className="voxa-dm-sidebar__list">
          {loadingList && conversations.length === 0 ? (
            <Spinner label="Carregando conversas..." />
          ) : displayedConversations.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: 8, margin: 0 }}>
              {dmTab === 'requests'
                ? 'Nenhum pedido de mensagem pendente.'
                : 'Nenhuma conversa ainda. Busque alguém acima para mandar a primeira mensagem.'}
            </p>
          ) : (
            displayedConversations.map((conv) => {
              const convUnread = unread.byConversation[conv.id] ?? 0;
              const isIncomingReq =
                conv.connectionStatus === 'PENDING_RECEIVED' ||
                conv.dmBlockReason === 'NEED_ACCEPTANCE_TO_REPLY';
              const isOutgoingReq =
                conv.connectionStatus === 'PENDING_SENT' ||
                conv.dmBlockReason === 'PENDING_ACCEPTANCE';
              return (
                <button
                  key={conv.id}
                  type="button"
                  className={`voxa-dm-item ${
                    conv.id === activeConversationId ? 'voxa-dm-item--active' : ''
                  } ${convUnread > 0 ? 'voxa-dm-item--unread' : ''}`.trim()}
                  onClick={() => {
                    setActiveConversationId(conv.id);
                    setMobileThreadOpen(true);
                    clearConversationUnread(conv.id);
                    navigate(`/dms/${conv.id}`);
                  }}
                >
                  <Avatar
                    displayName={conv.peer.displayName}
                    avatarUrl={conv.peer.avatarUrl}
                    size={36}
                    online={conv.peer.online}
                  />
                  <div className="voxa-dm-item__info">
                    <div className="voxa-dm-item__name">{conv.peer.displayName}</div>
                    <div className="voxa-dm-item__preview">
                      {conv.lastMessage
                        ? conv.lastMessage.previewText ||
                          formatChatMessagePreview(conv.lastMessage.content)
                        : `@${conv.peer.username}`}
                    </div>
                  </div>
                  {isIncomingReq ? (
                    <span className="voxa-dm-req-badge voxa-dm-req-badge--incoming">
                      Pedido recebido
                    </span>
                  ) : isOutgoingReq ? (
                    <span className="voxa-dm-req-badge voxa-dm-req-badge--outgoing">
                      Aguardando
                    </span>
                  ) : null}
                  {convUnread > 0 ? (
                    <span
                      className="voxa-unread-pill"
                      aria-label={`${convUnread} não lidas de ${conv.peer.displayName}`}
                    >
                      {convUnread > 99 ? '99+' : convUnread}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </aside>

      <section
        className="voxa-chat-panel voxa-glass-reading"
        aria-label="Conversa privada"
        {...(activeConversation ? dropzoneBind : {})}
      >
        {activeConversation && isDraggingFile ? (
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
        {error ? (
          <div style={{ padding: '12px 16px 0' }}>
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        ) : null}

        {!activeConversation ? (
          <EmptyState
            icon={<IconMessageCircle size={24} />}
            badge="Conversas privadas"
            title="Escolha ou inicie uma conversa"
            description="Busque alguém pelo @username ou clique em Enviar mensagem na lista de membros de um espaço."
          />
        ) : (
          <>
            <header className="voxa-chat-panel__header">
              <div className="voxa-chat-panel__header-left">
                <Button
                  variant="secondary"
                  size="sm"
                  className="voxa-dm-back-btn"
                  onClick={() => {
                    setMobileThreadOpen(false);
                    navigate('/dms');
                  }}
                  aria-label="Voltar para lista de conversas"
                >
                  <IconArrowLeft size={15} />
                  <span>Voltar</span>
                </Button>

                <Link
                  to={`/u/${activeConversation.peer.username}`}
                  className="voxa-dm-peer-link"
                  aria-label={`Ver perfil de ${activeConversation.peer.displayName}`}
                >
                  <Avatar
                    displayName={activeConversation.peer.displayName}
                    avatarUrl={activeConversation.peer.avatarUrl}
                    size={34}
                    online={activeConversation.peer.online}
                  />
                  <div style={{ minWidth: 0 }}>
                    <h2 className="voxa-chat-panel__title">
                      {activeConversation.peer.displayName}
                    </h2>
                    <span className="voxa-chat-panel__subtitle">
                      <span>@{activeConversation.peer.username}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          activeConversation.peer.online
                            ? 'voxa-presence-text--online'
                            : undefined
                        }
                      >
                        {activeConversation.peer.online ? 'Online' : 'Offline'}
                      </span>
                    </span>
                  </div>
                </Link>
              </div>
            </header>

            <div className="voxa-chat-panel__messages-wrap">
              <div
                ref={messagesContainerRef}
                className="voxa-chat-panel__messages"
                onScroll={handleMessagesScroll}
              >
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

                {loadingMessages ? (
                  <Spinner label="Carregando mensagens..." />
                ) : messages.length === 0 ? (
                  <EmptyState
                    icon={<IconMessageCircle size={24} />}
                    title="Nenhuma mensagem trocada ainda"
                    description={`Diga oi para ${activeConversation.peer.displayName} e comece a conversa.`}
                  />
                ) : (
                  messages.map((msg, index) => {
                    const prev = index > 0 ? messages[index - 1] : undefined;
                    const grouped = isGroupedWithPrevious(
                      prev
                        ? { authorId: prev.sender.id, createdAt: prev.createdAt }
                        : undefined,
                      { authorId: msg.sender.id, createdAt: msg.createdAt },
                    );
                    const timeStr = formatMessageTime(msg.createdAt);

                    return (
                      <article
                        key={msg.id}
                        className={`voxa-chat-msg ${
                          grouped
                            ? 'voxa-chat-msg--grouped'
                            : 'voxa-chat-msg--group-start'
                        } ${highlightedIds[msg.id] ? 'voxa-chat-msg--new' : ''}`.trim()}
                      >
                        {grouped ? (
                          <time
                            className="voxa-chat-msg__hover-time"
                            dateTime={msg.createdAt}
                            aria-label={`${msg.sender.displayName} às ${timeStr}`}
                          >
                            {timeStr}
                          </time>
                        ) : (
                          <Avatar
                            displayName={msg.sender.displayName}
                            avatarUrl={msg.sender.avatarUrl}
                            size={36}
                          />
                        )}
                        <div className="voxa-chat-msg__body">
                          {!grouped ? (
                            <div className="voxa-chat-msg__meta">
                              <span className="voxa-chat-msg__author">
                                {msg.sender.displayName}
                              </span>
                              <time className="voxa-chat-msg__time" dateTime={msg.createdAt}>
                                {timeStr}
                              </time>
                              {currentUser?.id === msg.sender.id && msg.content.trim() ? (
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

            {activeConversation.connectionStatus === 'PENDING_RECEIVED' ||
            activeConversation.dmBlockReason === 'NEED_ACCEPTANCE_TO_REPLY' ? (
              <div className="voxa-dm-decision-card voxa-glass-floating">
                <div>
                  <p className="voxa-dm-decision-card__title">
                    <strong>{activeConversation.peer.displayName}</strong> quer se
                    conectar com você
                  </p>
                  <p className="voxa-dm-decision-card__desc">
                    Aceitar este pedido conecta vocês dois e libera a conversa por
                    mensagem direta.
                  </p>
                </div>
                <div className="voxa-dm-decision-card__actions">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={decisionBusy}
                    onClick={() => {
                      void handleAcceptDmRequest();
                    }}
                  >
                    <IconCheck size={15} />
                    <span>Aceitar conexão e conversar</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="voxa-dm-decision-card__decline"
                    disabled={decisionBusy}
                    onClick={() => {
                      void handleDeclineDmRequest();
                    }}
                  >
                    <IconX size={15} />
                    <span>Recusar</span>
                  </Button>
                </div>
              </div>
            ) : activeConversation.connectionStatus === 'PENDING_SENT' ||
              activeConversation.dmBlockReason === 'PENDING_ACCEPTANCE' ||
              activeConversation.canSendMessage === false ? (
              <div
                className="voxa-dm-locked-bar"
                role="status"
                aria-live="polite"
              >
                <IconClock size={16} className="voxa-dm-locked-bar__icon" />
                <span>
                  Pedido enviado — aguardando @{activeConversation.peer.username}{' '}
                  aceitar para continuar a conversa.
                </span>
              </div>
            ) : (
              <>
                {activeConversation.connectionStatus === 'NONE' &&
                messages.length === 0 ? (
                  <div className="voxa-dm-request-notice" role="status">
                    <IconLink2 size={16} className="voxa-dm-request-notice__icon" />
                    <span>
                      Você ainda não está conectado com @
                      {activeConversation.peer.username}. Envie 1 mensagem inicial
                      junto com seu pedido de conexão.
                    </span>
                  </div>
                ) : null}

                <ChatComposer
                  draft={draft}
                  onDraftChange={setDraft}
                  placeholder={`Mensagem privada para ${activeConversation.peer.displayName}`}
                  inputAriaLabel={`Enviar mensagem para ${activeConversation.peer.displayName}`}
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
              </>
            )}
          </>
        )}

        <MediaLightboxModal
          attachment={lightboxState?.attachment ?? null}
          caption={lightboxState?.caption ?? null}
          onClose={() => setLightboxState(null)}
        />
      </section>
    </div>
  );
}
