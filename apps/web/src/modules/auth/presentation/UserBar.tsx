import { useState } from 'react';
import {
  Avatar,
  Button,
  IconLogOut,
  IconMoon,
  IconSun,
  IconVolume2,
  IconVolumeX,
  useTheme,
} from '../../../shared/ui';
import { useNotifications } from '../../notifications/application/notifications.context';
import { useAuth } from '../application/auth.context';
import { ProfileModal } from './ProfileModal';

export function UserBar() {
  const { user, logout } = useAuth();
  const { soundEnabled, toggleSound } = useNotifications();
  const { theme, toggleTheme } = useTheme();
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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

        <button
          type="button"
          className="voxa-user-chip"
          onClick={() => setProfileOpen(true)}
          aria-label={`Abrir perfil de ${user.displayName}`}
          title="Editar perfil"
        >
          <Avatar
            displayName={user.displayName}
            avatarUrl={user.avatarUrl}
            size={28}
            online={user.online}
          />
          <span className="voxa-user-chip__name">{user.displayName}</span>
        </button>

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
      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  );
}
