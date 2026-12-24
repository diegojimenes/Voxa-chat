import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Avatar,
  Button,
  IconLogOut,
  IconMoon,
  IconSun,
  IconUserPlus,
  IconVolume2,
  IconVolumeX,
  useTheme,
} from '../../../shared/ui';
import { useNotifications } from '../../notifications/application/notifications.context';
import { useAuth } from '../application/auth.context';
import { InvitationsModal } from './InvitationsModal';

export function UserBar() {
  const { user, logout } = useAuth();
  const { soundEnabled, toggleSound } = useNotifications();
  const { theme, toggleTheme } = useTheme();
  const [loggingOut, setLoggingOut] = useState(false);
  const [invitationsOpen, setInvitationsOpen] = useState(false);

  if (!user) {
    return null;
  }

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  const themeLabel =
    theme === 'dark' ? 'Alternar para modo claro' : 'Alternar para modo escuro';
  const soundLabel = soundEnabled
    ? 'Silenciar som de notificações'
    : 'Ativar som de notificações';

  return (
    <>
      <div className="voxa-user-controls">
        <Button
          variant="ghost"
          iconOnly
          onClick={toggleTheme}
          aria-label={themeLabel}
          title={themeLabel}
        >
          {theme === 'dark' ? <IconSun size={17} /> : <IconMoon size={17} />}
        </Button>

        <Button
          variant="ghost"
          iconOnly
          onClick={toggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundLabel}
          title={
            soundEnabled
              ? 'Som de notificações ativado'
              : 'Som de notificações silenciado'
          }
        >
          {soundEnabled ? <IconVolume2 size={17} /> : <IconVolumeX size={17} />}
        </Button>

        <Link
          to={`/u/${user.username}`}
          className="voxa-user-chip"
          aria-label={`Abrir perfil de ${user.displayName}`}
          title="Meu perfil"
        >
          <Avatar
            displayName={user.displayName}
            avatarUrl={user.avatarUrl}
            size={28}
            online={user.online}
          />
          <span className="voxa-user-chip__name">{user.displayName}</span>
        </Link>

        <Button
          variant="ghost"
          iconOnly
          onClick={() => setInvitationsOpen(true)}
          aria-label="Convidar pessoas"
          title="Convidar pessoas"
        >
          <IconUserPlus size={17} />
        </Button>

        <Button
          variant="ghost"
          iconOnly
          className="voxa-logout-btn"
          onClick={handleLogout}
          disabled={loggingOut}
          aria-label="Sair da conta"
          title="Sair da conta"
        >
          <IconLogOut size={17} />
        </Button>
      </div>
      <InvitationsModal open={invitationsOpen} onClose={() => setInvitationsOpen(false)} />
    </>
  );
}
