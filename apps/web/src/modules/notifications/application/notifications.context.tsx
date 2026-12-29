import {
  formatChatMessagePreview,
  MESSAGING_WS_EVENTS,
  type WsChannelMessageNotifyEvent,
  type WsDirectMessageNewEvent,
} from '@voxa/contracts';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useVoiceBridge } from '../../../shared/domain/voice-bridge';
import {
  socketClient,
  type SocketClient,
} from '../../../shared/infrastructure/realtime/socket-client';
import { useAuth } from '../../auth/application/auth.context';
import {
  createEmptyUnreadCounters,
  formatNotificationPreview,
  recomputeUnreadCounters,
  type ActiveChatView,
  type NotificationToast,
  type UnreadCounters,
} from '../domain/notification.types';
import {
  loadSoundPreference,
  playNotificationChime,
  saveSoundPreference,
} from '../infrastructure/notification-sound';

const MAX_TOASTS = 4;
const TOAST_AUTO_DISMISS_MS = 5000;
const BASE_DOCUMENT_TITLE = 'Zunir';

export interface NotificationsContextValue {
  unread: UnreadCounters;
  toasts: NotificationToast[];
  soundEnabled: boolean;
  setActiveChat: (view: ActiveChatView) => void;
  clearChannelUnread: (channelId: string) => void;
  clearConversationUnread: (conversationId: string) => void;
  dismissToast: (toastId: string) => void;
  toggleSound: () => void;
}

const defaultNotificationsValue: NotificationsContextValue = {
  unread: createEmptyUnreadCounters(),
  toasts: [],
  soundEnabled: true,
  setActiveChat: () => {},
  clearChannelUnread: () => {},
  clearConversationUnread: () => {},
  dismissToast: () => {},
  toggleSound: () => {},
};

export const NotificationsContext = createContext<NotificationsContextValue>(
  defaultNotificationsValue,
);

export function useNotifications(): NotificationsContextValue {
  return useContext(NotificationsContext);
}

export interface NotificationsProviderProps {
  children: ReactNode;
  socket?: SocketClient;
  soundPlayer?: () => void;
}

export function NotificationsProvider({
  children,
  socket = socketClient,
  soundPlayer = playNotificationChime,
}: NotificationsProviderProps) {
  const { user } = useAuth();
  const { deafened } = useVoiceBridge();

  const [unread, setUnread] = useState<UnreadCounters>(createEmptyUnreadCounters);
  const [toasts, setToasts] = useState<NotificationToast[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(loadSoundPreference);

  const activeChatRef = useRef<ActiveChatView>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const deafenedRef = useRef(deafened);
  const byChannelRef = useRef<Record<string, number>>({});
  const byConversationRef = useRef<Record<string, number>>({});
  const channelToGroupRef = useRef<Map<string, string>>(new Map());
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  soundEnabledRef.current = soundEnabled;
  deafenedRef.current = deafened;

  const syncUnreadState = useCallback(() => {
    setUnread(
      recomputeUnreadCounters(
        byChannelRef.current,
        channelToGroupRef.current,
        byConversationRef.current,
      ),
    );
  }, []);

  const clearAllToastTimers = useCallback(() => {
    for (const timer of toastTimersRef.current.values()) {
      clearTimeout(timer);
    }
    toastTimersRef.current.clear();
  }, []);

  const dismissToast = useCallback((toastId: string) => {
    const timer = toastTimersRef.current.get(toastId);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(toastId);
    }
    setToasts((prev) => prev.filter((item) => item.id !== toastId));
  }, []);

  const pushToast = useCallback(
    (toast: NotificationToast) => {
      setToasts((prev) => {
        const next = [...prev.filter((item) => item.id !== toast.id), toast];
        if (next.length > MAX_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_TOASTS);
          for (const item of evicted) {
            const oldTimer = toastTimersRef.current.get(item.id);
            if (oldTimer) {
              clearTimeout(oldTimer);
              toastTimersRef.current.delete(item.id);
            }
          }
          return next.slice(-MAX_TOASTS);
        }
        return next;
      });

      const existingTimer = toastTimersRef.current.get(toast.id);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        toastTimersRef.current.delete(toast.id);
        setToasts((prev) => prev.filter((item) => item.id !== toast.id));
      }, TOAST_AUTO_DISMISS_MS);
      toastTimersRef.current.set(toast.id, timer);
    },
    [],
  );

  const clearChannelUnread = useCallback(
    (channelId: string) => {
      if (!byChannelRef.current[channelId]) return;
      const next = { ...byChannelRef.current };
      delete next[channelId];
      byChannelRef.current = next;
      syncUnreadState();
    },
    [syncUnreadState],
  );

  const clearConversationUnread = useCallback(
    (conversationId: string) => {
      if (!byConversationRef.current[conversationId]) return;
      const next = { ...byConversationRef.current };
      delete next[conversationId];
      byConversationRef.current = next;
      syncUnreadState();
    },
    [syncUnreadState],
  );

  const setActiveChat = useCallback(
    (view: ActiveChatView) => {
      activeChatRef.current = view;
      if (!view) return;
      if (view.kind === 'channel') {
        if (view.groupId) {
          channelToGroupRef.current.set(view.channelId, view.groupId);
        }
        clearChannelUnread(view.channelId);
      } else if (view.kind === 'dm') {
        clearConversationUnread(view.conversationId);
      }
    },
    [clearChannelUnread, clearConversationUnread],
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveSoundPreference(next);
      return next;
    });
  }, []);

  const recordMessageSeen = useCallback((messageId: string): boolean => {
    const seen = seenMessageIdsRef.current;
    if (seen.has(messageId)) {
      return false;
    }
    seen.add(messageId);
    if (seen.size > 250) {
      const oldest = seen.values().next().value;
      if (oldest) {
        seen.delete(oldest);
      }
    }
    return true;
  }, []);

  // Reset state cleanly on logout
  useEffect(() => {
    if (!user) {
      clearAllToastTimers();
      byChannelRef.current = {};
      byConversationRef.current = {};
      channelToGroupRef.current.clear();
      seenMessageIdsRef.current.clear();
      activeChatRef.current = null;
      setUnread(createEmptyUnreadCounters());
      setToasts([]);
      if (typeof document !== 'undefined') {
        document.title = BASE_DOCUMENT_TITLE;
      }
    }
  }, [clearAllToastTimers, user]);

  // Clear unread when tab regains visibility on the currently open chat
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.hidden) return;
      const active = activeChatRef.current;
      if (!active) return;
      if (active.kind === 'channel') {
        clearChannelUnread(active.channelId);
      } else if (active.kind === 'dm') {
        clearConversationUnread(active.conversationId);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [clearChannelUnread, clearConversationUnread]);

  // Keep document.title synchronized with total unread count
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title =
      unread.totalAll > 0
        ? `(${unread.totalAll}) ${BASE_DOCUMENT_TITLE}`
        : BASE_DOCUMENT_TITLE;
  }, [unread.totalAll]);

  // Global Socket.IO notification listeners
  useEffect(() => {
    if (!user) return;

    const offChannelNotify = socket.on<WsChannelMessageNotifyEvent>(
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION,
      (payload) => {
        const msg = payload.message;
        if (msg.author.id === user.id) return;
        if (!recordMessageSeen(msg.id)) return;

        channelToGroupRef.current.set(payload.channelId, payload.groupId);

        const active = activeChatRef.current;
        const isTabHidden =
          typeof document !== 'undefined' && Boolean(document.hidden);
        const isViewingSameChannel =
          active?.kind === 'channel' &&
          active.channelId === payload.channelId &&
          !isTabHidden;

        if (isViewingSameChannel) {
          return;
        }

        byChannelRef.current = {
          ...byChannelRef.current,
          [payload.channelId]: (byChannelRef.current[payload.channelId] ?? 0) + 1,
        };
        syncUnreadState();

        const cleanChannelName = payload.channelName.replace(/^#/, '');
        pushToast({
          id: `ch-${msg.id}`,
          kind: 'channel',
          authorName: msg.author.displayName,
          authorAvatarUrl: msg.author.avatarUrl,
          originLabel: `#${cleanChannelName}`,
          preview: formatNotificationPreview(
            payload.previewText?.trim() ||
              formatChatMessagePreview(msg.content, msg.attachment),
          ),
          targetPath: `/groups/${payload.groupId}?channelId=${payload.channelId}`,
          groupId: payload.groupId,
          channelId: payload.channelId,
          createdAt: msg.createdAt,
        });

        if (soundEnabledRef.current && !deafenedRef.current) {
          soundPlayer();
        }
      },
    );

    const offDmNew = socket.on<WsDirectMessageNewEvent>(
      MESSAGING_WS_EVENTS.DM_MESSAGE_NEW,
      (payload) => {
        const msg = payload.message;
        if (msg.sender.id === user.id) return;
        if (!recordMessageSeen(msg.id)) return;

        const active = activeChatRef.current;
        const isTabHidden =
          typeof document !== 'undefined' && Boolean(document.hidden);
        const isViewingSameDm =
          active?.kind === 'dm' &&
          active.conversationId === msg.conversationId &&
          !isTabHidden;

        if (isViewingSameDm) {
          return;
        }

        byConversationRef.current = {
          ...byConversationRef.current,
          [msg.conversationId]: (byConversationRef.current[msg.conversationId] ?? 0) + 1,
        };
        syncUnreadState();

        pushToast({
          id: `dm-${msg.id}`,
          kind: 'dm',
          authorName: msg.sender.displayName,
          authorAvatarUrl: msg.sender.avatarUrl,
          originLabel: 'Mensagem direta',
          preview: formatNotificationPreview(
            formatChatMessagePreview(msg.content, msg.attachment),
          ),
          targetPath: `/dms/${msg.conversationId}`,
          conversationId: msg.conversationId,
          createdAt: msg.createdAt,
        });

        if (soundEnabledRef.current && !deafenedRef.current) {
          soundPlayer();
        }
      },
    );

    return () => {
      offChannelNotify();
      offDmNew();
    };
  }, [pushToast, recordMessageSeen, socket, soundPlayer, syncUnreadState, user]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      clearAllToastTimers();
    };
  }, [clearAllToastTimers]);

  const value = useMemo<NotificationsContextValue>(
    () => ({
      unread,
      toasts,
      soundEnabled,
      setActiveChat,
      clearChannelUnread,
      clearConversationUnread,
      dismissToast,
      toggleSound,
    }),
    [
      unread,
      toasts,
      soundEnabled,
      setActiveChat,
      clearChannelUnread,
      clearConversationUnread,
      dismissToast,
      toggleSound,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}
