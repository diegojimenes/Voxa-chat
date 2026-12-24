import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../modules/auth/application/auth.context';
import { AuthPage } from '../modules/auth/presentation/AuthPage';
import { Spinner } from '../shared/ui';
import { AppShell } from './layout/AppShell';
import { corePlugin } from './plugins/core.plugin';

function ProtectedShell() {
  const { status } = useAuth();
  if (status === 'loading') {
    return <Spinner label="Verificando sessão..." />;
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/auth" replace />;
  }
  return <AppShell />;
}

function PublicOnlyAuth() {
  const { status } = useAuth();
  if (status === 'loading') {
    return <Spinner label="Carregando Voxa..." />;
  }
  if (status === 'authenticated') {
    return <Navigate to="/groups" replace />;
  }
  return <AuthPage />;
}

export function AppRouter() {
  const { GroupsPage, DirectMessagesPage, FeedPage } = corePlugin;

  return (
    <Routes>
      <Route path="/auth" element={<PublicOnlyAuth />} />
      <Route element={<ProtectedShell />}>
        <Route path="/groups" element={<GroupsPage />} />
        <Route path="/groups/:groupId" element={<GroupsPage />} />
        <Route path="/dms" element={<DirectMessagesPage />} />
        <Route path="/dms/:conversationId" element={<DirectMessagesPage />} />
        <Route path="/feed" element={<FeedPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/groups" replace />} />
    </Routes>
  );
}
