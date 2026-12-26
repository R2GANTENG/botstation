import { AppLayout } from './layouts/AppLayout';
import { AuthLockScreen } from './components/AuthLockScreen';
import { ConfirmModal } from './components/ConfirmModal';
import { ToastStack } from './components/ToastStack';
import { BotStationProvider, useBotStation } from './stores/useBotStationStore';
import { DashboardPage } from './pages/DashboardPage';
import { ServersPage } from './pages/ServersPage';
import { ProcessesPage } from './pages/ProcessesPage';
import { TerminalPage } from './pages/TerminalPage';
import { LogsPage } from './pages/LogsPage';
import { BotsPage } from './pages/BotsPage';
import { ApiMonitorPage } from './pages/ApiMonitorPage';
import { SftpPage } from './pages/SftpPage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';

function WorkspaceRouter() {
  const { route } = useBotStation();

  switch (route) {
    case 'servers':
      return <ServersPage />;
    case 'processes':
      return <ProcessesPage />;
    case 'terminal':
      return <TerminalPage />;
    case 'logs':
      return <LogsPage />;
    case 'bots':
      return <BotsPage />;
    case 'apis':
      return <ApiMonitorPage />;
    case 'sftp':
      return <SftpPage />;
    case 'deployments':
      return <DeploymentsPage />;
    case 'notifications':
      return <NotificationsPage />;
    case 'settings':
      return <SettingsPage />;
    case 'dashboard':
    default:
      return <DashboardPage />;
  }
}

function AppShell() {
  const { isLocked, account } = useBotStation();

  if (isLocked && account) {
    return (
      <>
        <AuthLockScreen />
        <ToastStack />
      </>
    );
  }

  return (
    <>
      <AppLayout>
        <WorkspaceRouter />
      </AppLayout>
      <ConfirmModal />
      <ToastStack />
    </>
  );
}

export default function App() {
  return (
    <BotStationProvider>
      <AppShell />
    </BotStationProvider>
  );
}
