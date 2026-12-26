import { useMemo, useState } from 'react';
import { Play, Plus, RefreshCw, RotateCw, ScrollText, Search, Square, Trash2, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ModalPortal } from '../components/ModalPortal';
import { useBotStation } from '../stores/useBotStationStore';
import { validateProcessName } from '../services/validators';
import { formatUptime, surface } from '../styles/theme';
import type { Pm2Status } from '../types';

export function ProcessesPage() {
  const {
    activeServer,
    sessionIds,
    pm2InstalledByServer,
    processes,
    refreshPm2,
    controlProcess,
    addProcess,
    requestConfirm,
    setRoute,
    setSelectedLogProcess,
    settings,
  } = useBotStation();

  const isId = settings.language === 'id';
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Pm2Status>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    namespace: 'bots',
    mode: 'fork' as 'fork' | 'cluster',
    interpreter: 'node',
    scriptPath: '/home/deploy/apps/new-bot/index.js',
  });

  const serverProcesses = useMemo(() => {
    if (!activeServer) return [];
    return processes
      .filter((p) => p.serverId === activeServer.id)
      .filter((p) => statusFilter === 'all' || p.status === statusFilter)
      .filter((p) => {
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.namespace.toLowerCase().includes(q);
      });
  }, [activeServer, processes, statusFilter, query]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeServer) return;
    const err = validateProcessName(form.name);
    if (err) return setFormErr(err);
    if (!form.scriptPath.trim()) return setFormErr('Script path is required.');
    setStarting(true);
    setFormErr(null);
    const res = await addProcess({
      serverId: activeServer.id,
      name: form.name,
      namespace: form.namespace,
      mode: form.mode,
      interpreter: form.interpreter,
      scriptPath: form.scriptPath,
    });
    setStarting(false);
    if (!res.ok) {
      setFormErr(res.error ?? 'Failed to start process.');
      return;
    }
    setShowAdd(false);
    setFormErr(null);
    setForm({ ...form, name: '' });
  };

  const statusTone = (status: Pm2Status) => {
    switch (status) {
      case 'online':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'errored':
        return 'text-red-600 dark:text-red-400';
      case 'restarting':
        return 'text-amber-600 dark:text-amber-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  if (!activeServer) {
    return (
      <EmptyState
        icon={Play}
        title={isId ? 'Belum ada server VPS' : 'Select a server first'}
        description={
          isId
            ? 'Tambahkan server SSH terlebih dahulu untuk mengelola proses PM2 asli.'
            : 'Add or choose an SSH server profile to inspect its PM2 processes.'
        }
        actionLabel={isId ? 'Buka Servers' : 'Go to Servers'}
        onAction={() => setRoute('servers')}
      />
    );
  }

  const isConnected = Boolean(sessionIds[activeServer.id]);
  const pm2Missing = pm2InstalledByServer[activeServer.id] === false;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            PM2 Processes
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isConnected ? (
              <>
                {isId ? 'Mengelola PM2 langsung di' : 'Managing live PM2 on'}{' '}
                <span className="font-mono text-slate-700 dark:text-slate-300">{activeServer.name}</span>.
              </>
            ) : isId ? (
              `Belum terhubung ke ${activeServer.name}. Hubungkan SSH di menu Server terlebih dahulu.`
            ) : (
              `Not connected to ${activeServer.name}. Connect via SSH on the Servers page first.`
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={!isConnected || refreshing}
            onClick={async () => {
              setRefreshing(true);
              await refreshPm2(activeServer.id);
              setRefreshing(false);
            }}
            className={surface.btnSecondary}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button disabled={!isConnected} onClick={() => setShowAdd(true)} className={surface.btnPrimary}>
            <Plus className="h-4 w-4" />
            <span>Start Process</span>
          </button>
        </div>
      </div>

      {isConnected && pm2Missing && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          {isId
            ? 'PM2 belum terdeteksi di VPS ini. Install melalui Terminal dengan perintah: npm install -g pm2'
            : 'PM2 is not installed on this VPS yet. Install it via Terminal: npm install -g pm2'}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name or namespace..."
            className={`${surface.input} pl-9`}
          />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 self-start overflow-x-auto">
          {(['all', 'online', 'stopped', 'errored'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {serverProcesses.length === 0 ? (
        <EmptyState
          icon={Play}
          title="No matching processes"
          description="Try clearing your filter or start a new PM2 process on this node."
        />
      ) : (
        <div className={`overflow-x-auto rounded-xl ${surface.panel}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">ID</th>
                <th className="px-4 py-3">Name &amp; Script</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">CPU</th>
                <th className="px-4 py-3 text-right">Memory</th>
                <th className="px-4 py-3 text-right">Restarts</th>
                <th className="px-4 py-3 text-right">Uptime</th>
                <th className="px-5 py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {serverProcesses.map((proc) => (
                <tr key={proc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-5 py-3.5 font-mono text-xs tabular-nums text-slate-400">
                    {proc.pmId}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                      {proc.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {proc.namespace} · {proc.mode} · {proc.interpreter}
                    </div>
                  </td>
                  <td className={`px-4 py-3.5 text-xs font-medium capitalize ${statusTone(proc.status)}`}>
                    {proc.status}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {proc.cpu.toFixed(1)}%
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {proc.memoryMb.toFixed(1)} MB
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {proc.restarts}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {proc.uptimeSeconds > 0 ? formatUptime(proc.uptimeSeconds) : '—'}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {proc.status === 'online' ? (
                        <button
                          onClick={() => controlProcess(proc.id, 'stop')}
                          aria-label={`Stop ${proc.name}`}
                          title="Stop"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        >
                          <Square className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          onClick={() => controlProcess(proc.id, 'start')}
                          aria-label={`Start ${proc.name}`}
                          title="Start"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => controlProcess(proc.id, 'restart')}
                        aria-label={`Restart ${proc.name}`}
                        title="Restart"
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => controlProcess(proc.id, 'reload')}
                        aria-label={`Reload ${proc.name}`}
                        title="Zero-downtime reload"
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setSelectedLogProcess(proc.name);
                          setRoute('logs');
                        }}
                        aria-label={`Logs for ${proc.name}`}
                        title="Inspect logs"
                        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      >
                        <ScrollText className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          requestConfirm({
                            title: `Delete PM2 process "${proc.name}"?`,
                            description:
                              'This stops the process and removes it from the PM2 daemon process list on this server.',
                            confirmLabel: 'Delete Process',
                            danger: true,
                            onConfirm: () => controlProcess(proc.id, 'delete'),
                          })
                        }
                        aria-label={`Delete ${proc.name}`}
                        title="Delete"
                        className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && (
        <ModalPortal onClose={() => setShowAdd(false)}>
          <form onSubmit={handleAdd} className={`w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Start New PM2 Process
              </h3>
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            {formErr && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {formErr}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Process Name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="notify-bot"
                  className={`font-mono ${surface.input}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Namespace</label>
                  <input value={form.namespace} onChange={(e) => setForm({ ...form, namespace: e.target.value })} className={surface.input} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Exec Mode</label>
                  <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as 'fork' | 'cluster' })} className={surface.input}>
                    <option value="fork">fork</option>
                    <option value="cluster">cluster</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Interpreter</label>
                <select value={form.interpreter} onChange={(e) => setForm({ ...form, interpreter: e.target.value })} className={surface.input}>
                  <option value="node">node</option>
                  <option value="python3">python3</option>
                  <option value="bash">bash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Script Path</label>
                <input value={form.scriptPath} onChange={(e) => setForm({ ...form, scriptPath: e.target.value })} className={`font-mono ${surface.input}`} />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className={surface.btnSecondary}>Cancel</button>
              <button type="submit" disabled={starting} className={surface.btnPrimary}>
                {starting ? (isId ? 'Menjalankan...' : 'Starting...') : 'Start Process'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
