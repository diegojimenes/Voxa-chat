import { useNavigate } from 'react-router-dom';
import { Avatar, IconX } from '../../../shared/ui';
import { useNotifications } from '../application/notifications.context';
import type { NotificationToast } from '../domain/notification.types';
import './notifications.css';

export function NotificationToastStack() {
  const navigate = useNavigate();
  const { toasts, dismissToast, clearChannelUnread, clearConversationUnread } =
    useNotifications();

  if (toasts.length === 0) {
    return null;
  }

  const handleOpenToast = (toast: NotificationToast) => {
    if (toast.channelId) {
      clearChannelUnread(toast.channelId);
    }
    if (toast.conversationId) {
      clearConversationUnread(toast.conversationId);
    }
    dismissToast(toast.id);
    navigate(toast.targetPath);
  };

  return (
    <div
      className="voxa-toast-stack"
      role="region"
      aria-label="Notificações de novas mensagens"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div key={toast.id} className="voxa-toast voxa-glass-floating" role="status">
          <button
            type="button"
            className="voxa-toast__trigger"
            onClick={() => handleOpenToast(toast)}
          >
            <Avatar
              displayName={toast.authorName}
              avatarUrl={toast.authorAvatarUrl}
              size={36}
            />
            <div className="voxa-toast__content">
              <div className="voxa-toast__head">
                <span className="voxa-toast__author">{toast.authorName}</span>
                <span className="voxa-toast__origin">
                  <span className="voxa-toast__dot" aria-hidden="true" />
                  {toast.originLabel}
                </span>
              </div>
              <p className="voxa-toast__preview">{toast.preview}</p>
            </div>
          </button>
          <button
            type="button"
            className="voxa-toast__close"
            onClick={() => dismissToast(toast.id)}
            aria-label="Fechar notificação"
          >
            <IconX size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
