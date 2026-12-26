import { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  ChevronRight,
  Cpu,
  FolderOpen,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  Rocket,
  ScrollText,
  Search,
  Server,
  Settings,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { CommandPalette } from '../components/CommandPalette';
import { useBotStation } from '../stores/useBotStationStore';
import { useEscapeKey } from '../hooks/useHotkeys';
import type { I18nKey } from '../services/i18n';
import type { RouteId } from '../types';

const NAV_GROUPS: Array<{
  labelKey: I18nKey;
  items: Array<{ id: RouteId; labelKey: I18nKey; icon: typeof LayoutDashboard }>;
}> = [
  {
    labelKey: 'nav.group.operations',
    items: [
      { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      { id: 'servers', labelKey: 'nav.servers', icon: Server },
      { id: 'processes', labelKey: 'nav.processes', icon: Cpu },
    ],
  },
  {
    labelKey: 'nav.group.runtime',
    items: [
      { id: 'terminal', labelKey: 'nav.terminal', icon: Terminal },
      { id: 'logs', labelKey: 'nav.logs', icon: ScrollText },
      { id: 'bots', labelKey: 'nav.bots', icon: Bot },
      { id: 'apis', labelKey: 'nav.apis', icon: Activity },
    ],
  },
  {
    labelKey: 'nav.group.delivery',
    items: [
      { id: 'sftp', labelKey: 'nav.sftp', icon: FolderOpen },
      { id: 'deployments', labelKey: 'nav.deployments', icon: Rocket },
      { id: 'notifications', labelKey: 'nav.notifications', icon: Bell },
      { id: 'settings', labelKey: 'nav.settings', icon: Settings },
    ],
  },
];

const ROUTE_TITLE_KEYS: Record<RouteId, I18nKey> = {
  dashboard: 'nav.dashboard',
  servers: 'nav.servers',
  processes: 'nav.processes',
  terminal: 'nav.terminal',
  logs: 'nav.logs',
  bots: 'nav.bots',
  apis: 'nav.apis',
  sftp: 'nav.sftp',
  deployments: 'nav.deployments',
  notifications: 'nav.notifications',
  settings: 'nav.settings',
};

export function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    route,
    setRoute,
    servers,
    activeServerId,
    setActiveServerId,
    activeServer,
    notifications,
    settings,
    updateSettings,
    isTauri,
    t,
    account,
    lockApp,
  } = useBotStation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEscapeKey(() => setMobileOpen(false), mobileOpen);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#fafaf8] dark:bg-[#0c0c0f] border-r border-zinc-900/[0.08] dark:border-white/[0.07]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-zinc-900/[0.07] dark:border-white/[0.06]">
        <button
          onClick={() => {
            setRoute('dashboard');
            setMobileOpen(false);
          }}
          className="group flex items-center gap-2.5 whitespace-nowrap shrink-0"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-[#bef264] dark:bg-[#bef264] dark:text-[#09090b] text-[11px] font-extrabold tracking-tight transition-transform duration-200 group-hover:scale-105 shrink-0">
            EZ
          </span>
          <span className="flex flex-col items-start text-left leading-none">
            <span
              className="text-[16px] font-bold tracking-[-0.02em] text-zinc-950 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              EstebanZX
            </span>
            <span className="mt-1 text-[9.5px] font-medium tracking-wide text-zinc-500 dark:text-zinc-400">
              software by R2 DEVELOPER
            </span>
          </span>
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden rounded-lg p-1 text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Quick jump trigger */}
      <div className="px-3 pt-3.5">
        <button
          onClick={() => {
            setPaletteOpen(true);
            setMobileOpen(false);
          }}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-900/[0.08] dark:border-white/[0.07] bg-white dark:bg-white/[0.025] px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400 hover:border-zinc-900/20 dark:hover:border-white/[0.14] hover:text-zinc-900 dark:hover:text-zinc-100 transition-all duration-150"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5" />
            <span>{t('chrome.quickJump')}</span>
          </span>
          <kbd className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">Ctrl K</kbd>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.labelKey}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              {t(group.labelKey)}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setRoute(item.id);
                      setMobileOpen(false);
                    }}
                    className={`group flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.985] whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-white/[0.08] dark:text-[#bef264]'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/55 dark:hover:bg-white/[0.04] hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                          active
                            ? 'text-[#bef264]'
                            : 'opacity-75 group-hover:opacity-100'
                        }`}
                      />
                      <span className="truncate">{t(item.labelKey)}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          active ? 'text-[#bef264]' : 'text-zinc-900 dark:text-[#bef264]'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-zinc-900/[0.07] dark:border-white/[0.06] px-3.5 py-3 space-y-2.5">
        {account && (
          <button
            onClick={lockApp}
            className="flex w-full items-center justify-between rounded-lg border border-zinc-900/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.03] px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <Lock className="h-3.5 w-3.5 text-zinc-500 dark:text-[#bef264] shrink-0" />
              <span className="truncate">{t('chrome.lockApp')}</span>
            </span>
            <span className="font-mono text-[10px] text-zinc-400 shrink-0">
              {account.totpEnabled ? '2FA' : 'LOCK'}
            </span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 px-0.5">
          <span className="truncate">{isTauri ? t('chrome.desktop') : t('chrome.preview')}</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() =>
                updateSettings({ language: settings.language === 'id' ? 'en' : 'id' })
              }
              className="rounded-md px-2 py-1 text-[11px] font-semibold uppercase text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-all"
              aria-label="Toggle language"
            >
              {settings.language === 'id' ? 'ID' : 'EN'}
            </button>
            <button
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] active:scale-95 transition-all"
              aria-label="Toggle color theme"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>{t('chrome.light')}</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>{t('chrome.dark')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-[#f5f5f2] text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="relative z-10 hidden lg:block w-[248px] shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden r2-backdrop-enter">
          <div className="fixed inset-0 bg-zinc-950/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-50 w-64 max-w-[82vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-zinc-900/[0.08] dark:border-white/[0.07] bg-[#f5f5f2]/90 dark:bg-[#09090b]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <button
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg p-1.5 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden sm:inline font-mono text-xs text-zinc-400 dark:text-zinc-500 whitespace-nowrap shrink-0">
              {activeServer?.name ?? 'Workspace'}
            </span>
            <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <h1
              className="truncate text-[15px] font-semibold tracking-tight text-zinc-950 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t(ROUTE_TITLE_KEYS[route])}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <label htmlFor="active-node-select" className="sr-only">
              Active server
            </label>
            <select
              id="active-node-select"
              value={activeServerId}
              onChange={(e) => setActiveServerId(e.target.value)}
              className="rounded-lg border border-zinc-300/90 dark:border-white/[0.1] bg-white dark:bg-[#111114] px-3 py-1.5 font-mono text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:border-zinc-900 dark:focus:border-lime-300/60 focus:outline-none max-w-[210px] transition-colors"
            >
              {servers.map((srv) => (
                <option key={srv.id} value={srv.id} className="bg-white dark:bg-[#111114]">
                  {srv.name} ({srv.region})
                </option>
              ))}
              {servers.length === 0 && <option value="">No servers</option>}
            </select>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div key={route} className="mx-auto max-w-[1320px] r2-page-enter">
            {children}
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
