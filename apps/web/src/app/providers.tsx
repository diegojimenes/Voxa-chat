import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../modules/auth/application/auth.context';
import { MusicProvider } from '../modules/music/application/music.context';
import { NotificationsProvider } from '../modules/notifications/application/notifications.context';
import { SoundpadProvider } from '../modules/soundpad/application/soundpad.context';
import { ThemeProvider } from '../shared/ui/theme.context';
import { voicePlugin } from './plugins/voice.plugin';

export interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const { VoiceProvider } = voicePlugin;
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <VoiceProvider>
            <MusicProvider>
              <SoundpadProvider>
                <NotificationsProvider>{children}</NotificationsProvider>
              </SoundpadProvider>
            </MusicProvider>
          </VoiceProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
