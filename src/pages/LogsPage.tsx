import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useBotStation } from '../stores/useBotStationStore';
import { surface } from '../styles/theme';
import type { LogLevel } from '../types';

export function LogsPage() {
  const {
    activeServer,
    sessionIds,
    logs,
    processes,
    logsPaused,
    setLogsPaused,
    refreshLogs,
    clearLogs,
    selectedLogProcess,
    setSelectedLogProcess,
    settings,
  } = useBotStation();

  const isId = settings.language === 'id';
  const [refreshing, setRefreshing] = useState(false);
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all');
  const [search, setSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const viewerRef = useRef<HTMLDivElement>(null);
  const isConnected = Boolean(activeServer && sessionIds[activeServer.id]);

  const serverProcesses = useMemo(
    () => (activeServer ? processes.filter((p) => p.serverId === activeServer.id) : []),
    [activeServer, processes]
  );

  const filteredLogs = useMemo(() => {
    return logs
      .filter((l) => !activeServer || l.serverId === activeServer.id)
      .filter((l) => !selectedLogProcess || l.processName === selectedLogProcess)
      .filter((l) => levelFilter === 'all' || l.level === levelFilter)
      .filter((l) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return l.message.toLowerCase().includes(q) || l.processName.toLowerCase().includes(q);
      });
  }, [logs, activeServer, selectedLogProcess, levelFilter, search]);

  useEffect(() => {
    if (autoScroll && viewerRef.current) {
      viewerRef.current.scrollTop = viewerRef.current.scrollHeight;
    }
  }, [filteredLogs.length, autoScroll]);

  const handleExport = () => {
    const content = filteredLogs
      .map((l) => `${l.timestamp} [${l.level.toUpperCase()}] [${l.processName}] ${l.message}`)
      .join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estebanzx-${activeServer?.name ?? 'logs'}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const levelTone = (level: LogLevel) => {
    if (level === 'error') return 'text-red-400';
    if (level === 'warn') return 'text-amber-400';
    return 'text-sky-400';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Live Logs
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time stream with automatic secret redaction enabled in Settings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={!isConnected || refreshing}
            onClick={async () => {
              if (!activeServer) return;
              setRefreshing(true);
              await refreshLogs(activeServer.id, selectedLogProcess ?? undefined);
              setRefreshing(false);
            }}
            className={surface.btnSecondary}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={() => setLogsPaused(!logsPaused)}
            className={surface.btnSecondary}
          >
            {logsPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{logsPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button onClick={handleExport} className={surface.btnSecondary}>
            <Download className="h-3.5 w-3.5" />
            <span>Export .log</span>
          </button>
          <button onClick={() => clearLogs(activeServer?.id)} className={surface.btnSecondary}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search log lines..."
              className={`${surface.input} pl-9`}
            />
          </div>
          <select
            value={selectedLogProcess ?? ''}
            onChange={(e) => setSelectedLogProcess(e.target.value || null)}
            className={`${surface.input} sm:w-52`}
          >
            <option value="">All processes</option>
            {serverProcesses.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
            {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setLevelFilter(lvl)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium uppercase transition-colors ${
                  levelFilter === lvl
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            Auto-scroll
          </label>
        </div>
      </div>

      {/* Log Stream Window */}
      <div
        ref={viewerRef}
        className="h-[500px] overflow-y-auto rounded-xl border border-slate-800 bg-[#090e1a] p-4 font-mono text-xs leading-6 text-slate-200"
      >
        {filteredLogs.length === 0 ? (
          <div className="py-12 text-center text-slate-500">
            {isConnected
              ? isId
                ? 'Belum ada baris log. Klik Refresh untuk mengambil log PM2 terbaru dari VPS.'
                : 'No log lines yet. Click Refresh to pull recent PM2 logs from your VPS.'
              : isId
              ? 'Belum terhubung ke server SSH. Hubungkan server di menu Server untuk melihat log asli.'
              : 'Not connected to an SSH server. Connect on the Servers page to view real logs.'}
          </div>
        ) : (
          filteredLogs.map((l) => (
            <div key={l.id} className="flex gap-3 border-b border-slate-900/80 py-0.5 hover:bg-slate-900/60">
              <span className="shrink-0 text-slate-500 tabular-nums">
                {new Date(l.timestamp).toLocaleTimeString([], { hour12: false })}
              </span>
              <span className={`w-12 shrink-0 uppercase font-medium ${levelTone(l.level)}`}>
                {l.level}
              </span>
              <span className="w-36 shrink-0 truncate text-slate-400">
                {l.processName}
              </span>
              <span className="min-w-0 flex-1 break-words text-slate-100">
                {l.message}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
