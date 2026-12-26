import { useState } from 'react';
import { Activity, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { Sparkline } from '../components/Sparkline';
import { EmptyState } from '../components/EmptyState';
import { ModalPortal } from '../components/ModalPortal';
import { useBotStation } from '../stores/useBotStationStore';
import { formatRelativeTime, surface } from '../styles/theme';

export function ApiMonitorPage() {
  const { apis, saveApiMonitor, deleteApiMonitor, probeApi, requestConfirm, activeServerId } = useBotStation();
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    url: '',
    method: 'GET' as 'GET' | 'HEAD',
    expectedStatus: 200,
    intervalSecs: 60,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Monitor name is required.');
    const err = saveApiMonitor({
      name: form.name,
      url: form.url,
      method: form.method,
      expectedStatus: Number(form.expectedStatus) || 200,
      intervalSecs: Number(form.intervalSecs) || 60,
      serverId: activeServerId,
    });
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setModalOpen(false);
    setForm({ name: '', url: '', method: 'GET', expectedStatus: 200, intervalSecs: 60 });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            API Monitor
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            HTTP/HTTPS health checks with latency history and SSRF blocking for cloud metadata and loopback addresses.
          </p>
        </div>
        <button onClick={() => setModalOpen(true)} className={surface.btnPrimary}>
          <Plus className="h-4 w-4" />
          <span>Add Endpoint</span>
        </button>
      </div>

      {apis.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No endpoints monitored"
          description="Add an HTTP or HTTPS health endpoint to monitor uptime and latency."
          actionLabel="Add Endpoint"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className={`overflow-x-auto rounded-xl ${surface.panel}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Endpoint</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3 text-right">HTTP</th>
                <th className="px-4 py-3 text-right">Latency</th>
                <th className="px-4 py-3">Trend</th>
                <th className="px-4 py-3 text-right">Uptime</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {apis.map((api) => (
                <tr key={api.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-5 py-4">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{api.name}</div>
                    <div className="mt-0.5 max-w-[280px] truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                      {api.method} {api.url}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-xs">
                    <div
                      className={`font-medium capitalize ${
                        api.status === 'up'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : api.status === 'degraded'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {api.status === 'up' ? 'Healthy' : api.status === 'down' ? 'Down' : 'Degraded'}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatRelativeTime(api.lastCheckedAt)}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {api.lastStatusCode ?? '—'}
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {api.lastLatencyMs} ms
                  </td>
                  <td className="px-4 py-4">
                    <Sparkline values={api.historyMs} healthy={api.status === 'up'} />
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {api.uptimePercent.toFixed(2)}%
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button onClick={() => probeApi(api.id)} className={surface.btnGhost}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Probe</span>
                      </button>
                      <button
                        onClick={() =>
                          requestConfirm({
                            title: `Delete monitor "${api.name}"?`,
                            description: 'Stops tracking uptime and latency for this URL.',
                            confirmLabel: 'Delete',
                            danger: true,
                            onConfirm: () => deleteApiMonitor(api.id),
                          })
                        }
                        aria-label={`Delete ${api.name}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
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

      {modalOpen && (
        <ModalPortal onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSubmit} className={`w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Add API Endpoint
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Name</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Orders API Health" className={surface.input} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">HTTPS URL</label>
                <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://api.example.org/healthz" className={`font-mono ${surface.input}`} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Method</label>
                  <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as 'GET' | 'HEAD' })} className={surface.input}>
                    <option value="GET">GET</option>
                    <option value="HEAD">HEAD</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expected</label>
                  <input type="number" value={form.expectedStatus} onChange={(e) => setForm({ ...form, expectedStatus: Number(e.target.value) })} className={`font-mono ${surface.input}`} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Interval (s)</label>
                  <input type="number" min={10} value={form.intervalSecs} onChange={(e) => setForm({ ...form, intervalSecs: Number(e.target.value) })} className={`font-mono ${surface.input}`} />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className={surface.btnSecondary}>Cancel</button>
              <button type="submit" className={surface.btnPrimary}>Save Monitor</button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
