import { Link, NavLink, Outlet } from 'react-router-dom';
import { UserBar } from '../../modules/auth/presentation/UserBar';
import { useNotifications } from '../../modules/notifications/application/notifications.context';
import { NotificationToastStack } from '../../modules/notifications/presentation/NotificationToastStack';
import { useVoiceBridge } from '../../shared/domain/voice-bridge';
import {
  IconCompass,
  IconMessageCircle,
  IconSpaces,
  IconVoxaMark,
} from '../../shared/ui/icons';
import { voicePlugin } from '../plugins/voice.plugin';

const NAV_ITEMS = [
  {
    to: '/groups',
    label: 'Espaços',
    icon: IconSpaces,
    badgeKey: 'groups' as const,
  },
  {
    to: '/dms',
    label: 'Mensagens',
    icon: IconMessageCircle,
    badgeKey: 'dms' as const,
  },
  {
    to: '/feed',
    label: 'Feed',
    icon: IconCompass,
    badgeKey: null,
  },
] as const;

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export function AppShell() {
  const { VoiceStatusBar, VoiceStage } = voicePlugin;
  const { unread } = useNotifications();
  const { activeChannelId } = useVoiceBridge();
  const inVoice = activeChannelId !== null;

  return (
    <div className={`voxa-shell ${inVoice ? 'voxa-shell--in-voice' : ''}`.trim()}>
      <header className="voxa-topnav voxa-glass-floating">
        <Link to="/groups" className="voxa-topnav__brand" aria-label="Voxa — Ir para Espaços">
          <span className="voxa-brand-mark" aria-hidden="true">
            <IconVoxaMark size={18} />
          </span>
          <span className="voxa-topnav__wordmark">Voxa</span>
        </Link>

        <nav className="voxa-segmented-nav" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const count =
              item.badgeKey === 'groups'
                ? unread.totalGroups
                : item.badgeKey === 'dms'
                  ? unread.totalDms
                  : 0;

            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `voxa-segmented-tab ${isActive ? 'voxa-segmented-tab--active' : ''}`
                }
              >
                <Icon size={16} className="voxa-segmented-tab__icon" />
                <span>{item.label}</span>
                {count > 0 ? (
                  <span
                    className="voxa-unread-pill"
                    aria-label={`${count} não lidas em ${item.label}`}
                  >
                    {formatBadgeCount(count)}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="voxa-topnav__right">
          <UserBar />
        </div>
      </header>

      <main className="voxa-shell__content">
        <VoiceStage />
        <Outlet />
      </main>

      <VoiceStatusBar />
      <NotificationToastStack />
    </div>
  );
}
