import { AppProviders } from './providers';
import { AppRouter } from './router';
import { DesktopTitleBar } from './DesktopTitleBar';
import './desktop-titlebar.css';
import { ClientUpdateBanner } from './ClientUpdateBanner';

export function App() {
  return (
    <AppProviders>
      <div className="voxa-desktop-root">
        <DesktopTitleBar />
        <ClientUpdateBanner />
        <AppRouter />
      </div>
    </AppProviders>
  );
}
