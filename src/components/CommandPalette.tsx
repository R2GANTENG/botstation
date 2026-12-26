import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  Cpu,
  FolderOpen,
  Globe,
  LayoutDashboard,
  Lock,
  Moon,
  Rocket,
  ScrollText,
  Search,
  Server,
  Settings,
  Sun,
  Terminal,
} from 'lucide-react';
import { useBotStation } from '../stores/useBotStationStore';
import type { RouteId } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: typeof LayoutDashboard;
  run: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const {
    setRoute,
    servers,
    setActiveServerId,
    activeServerId,
    settings,
    updateSettings,
    addTerminalTab,
    processes,
    controlProcess,
    t,
    account,
    lockApp,
  } = useBotStation();

  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const pages: Array<[RouteId, string, typeof LayoutDashboard]> = [
      ['dashboard', t('nav.dashboard'), LayoutDashboard],
      ['servers', t('nav.servers'), Server],
      ['processes', t('nav.processes'), Cpu],
      ['terminal', t('nav.terminal'), Terminal],
      ['logs', t('nav.logs'), ScrollText],
      ['bots', t('nav.bots'), Bot],
      ['apis', t('nav.apis'), Activity],
      ['sftp', t('nav.sftp'), FolderOpen],
      ['deployments', t('nav.deployments'), Rocket],
      ['notifications', t('nav.notifications'), Bell],
      ['settings', t('nav.settings'), Settings],
    ];

    const list: PaletteItem[] = pages.map(([id, label, icon]) => ({
      id: `page-${id}`,
      group: 'Navigation',
      label,
      hint: 'Jump',
      icon,
      run: () => {
        setRoute(id);
        onClose();
      },
    }));

    for (const srv of servers) {
      list.push({
        id: `srv-${srv.id}`,
        group: 'Switch Server',
        label: srv.name,
        hint: srv.region,
        icon: Server,
        run: () => {
          setActiveServerId(srv.id);
          onClose();
        },
      });
    }

    list.push({
      id: 'act-new-term',
      group: 'Actions',
      label: 'Open New Terminal Tab',
      hint: 'SSH',
      icon: Terminal,
      run: () => {
        addTerminalTab(activeServerId);
        setRoute('terminal');
        onClose();
      },
    });

    list.push({
      id: 'act-theme',
      group: 'Actions',
      label: settings.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
      hint: 'Theme',
      icon: settings.theme === 'dark' ? Sun : Moon,
      run: () => {
        updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
        onClose();
      },
    });

    list.push({
      id: 'act-lang',
      group: 'Actions',
      label: settings.language === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia',
      hint: settings.language === 'id' ? 'EN' : 'ID',
      icon: Globe,
      run: () => {
        updateSettings({ language: settings.language === 'id' ? 'en' : 'id' });
        onClose();
      },
    });

    if (account) {
      list.push({
        id: 'act-lock',
        group: 'Actions',
        label: t('chrome.lockApp'),
        hint: '2FA',
        icon: Lock,
        run: () => {
          lockApp();
          onClose();
        },
      });
    }

    for (const proc of processes.slice(0, 6)) {
      list.push({
        id: `restart-${proc.id}`,
        group: 'PM2 Quick Restart',
        label: `Restart ${proc.name}`,
        hint: proc.status,
        icon: Cpu,
        run: () => {
          controlProcess(proc.id, 'restart');
          onClose();
        },
      });
    }

    return list;
  }, [
    servers,
    processes,
    activeServerId,
    settings.theme,
    settings.language,
    account,
    t,
    lockApp,
    setRoute,
    setActiveServerId,
    addTerminalTab,
    updateSettings,
    controlProcess,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        (i.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [items, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => Math.min(filtered.length - 1, c + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => Math.max(0, c - 1));
    } else if (e.key === 'Enter' && filtered[cursor]) {
      e.preventDefault();
      filtered[cursor].run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[14vh] backdrop-blur-sm r2-backdrop-enter"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-zinc-900/10 dark:border-white/[0.1] bg-white dark:bg-[#111114] shadow-2xl r2-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-zinc-900/[0.07] dark:border-white/[0.07] px-4 py-3.5">
          <Search className="h-4 w-4 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to page, server, or action..."
            className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block font-mono text-[10px] text-zinc-400">ESC</kbd>
        </div>

        <ul className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <li className="px-3 py-8 text-center text-xs text-zinc-500">
              No matching commands found.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === cursor;
              return (
                <li key={item.id}>
                  <button
                    onMouseEnter={() => setCursor(idx)}
                    onClick={item.run}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? 'bg-zinc-900 text-white dark:bg-white/[0.09] dark:text-[#bef264]'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 opacity-80" />
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span
                      className={`text-[11px] font-mono shrink-0 ${
                        active ? 'text-zinc-300 dark:text-lime-200/80' : 'text-zinc-400'
                      }`}
                    >
                      {item.group}
                      {item.hint ? ` · ${item.hint}` : ''}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
