import { AppProviders } from './providers';
import { AppRouter } from './router';
import { DesktopTitleBar } from './DesktopTitleBar';
import './desktop-titlebar.css';

export function App() {
  return (
    <AppProviders>
      <div className="voxa-desktop-root">
        <DesktopTitleBar />
        <AppRouter />
      </div>
    </AppProviders>
  );
}
