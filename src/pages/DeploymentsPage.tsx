import { useState } from 'react';
import { History, Play, Plus, Rocket, RotateCcw, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ModalPortal } from '../components/ModalPortal';
import { useBotStation } from '../stores/useBotStationStore';
import { formatRelativeTime, surface } from '../styles/theme';

export function DeploymentsPage() {
  const {
    deployments,
    deploymentRuns,
    servers,
    activeServerId,
    addDeployment,
    triggerDeployment,
    rollbackDeployment,
    requestConfirm,
  } = useBotStation();

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    appName: '',
    serverId: activeServerId,
    repoUrl: '',
    appDir: '/home/deploy/apps/',
    branch: 'main',
    buildCommand: 'npm ci --omit=dev && npm run build',
    pm2Process: '',
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.appName.trim() || !form.pm2Process.trim()) return;
    addDeployment({
      serverId: form.serverId || servers[0]?.id || '',
      appName: form.appName.trim(),
      repoUrl: form.repoUrl.trim(),
      appDir: form.appDir.trim(),
      branch: form.branch.trim() || 'main',
      buildCommand: form.buildCommand.trim(),
      pm2Process: form.pm2Process.trim(),
    });
    setModalOpen(false);
    setForm({ ...form, appName: '', repoUrl: '', pm2Process: '' });
  };

  const serverName = (id: string) => servers.find((s) => s.id === id)?.name ?? 'Unknown';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Deployment Manager
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Run safely quoted Git pull, build, and PM2 zero-downtime reload workflows with release rollback.
          </p>
        </div>
        <button onClick={() => setModalOpen(true)} className={surface.btnPrimary}>
          <Plus className="h-4 w-4" />
          <span>New Target</span>
        </button>
      </div>

      {deployments.length === 0 ? (
        <EmptyState
          icon={Rocket}
          title="No deployment targets"
          description="Configure a repository branch, build step, and PM2 process to deploy cleanly."
          actionLabel="New Target"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {deployments.map((dep) => (
            <div key={dep.id} className={`flex flex-col justify-between rounded-xl p-5 ${surface.panel}`}>
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {dep.appName}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {serverName(dep.serverId)} · {dep.branch} · {dep.pm2Process}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium capitalize ${
                      dep.status === 'running'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {dep.status === 'running' ? 'Deploying...' : 'Ready'}
                  </span>
                </div>

                <dl className="mt-4 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Directory</dt>
                    <dd className="truncate font-mono text-slate-700 dark:text-slate-300">{dep.appDir}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Current Release</dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {dep.lastReleaseSha} · {formatRelativeTime(dep.lastDeployedAt)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Rollback Target</dt>
                    <dd className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {dep.previousReleaseSha}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-5 flex items-center gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  disabled={dep.status === 'running'}
                  onClick={() => triggerDeployment(dep.id)}
                  className={surface.btnPrimary}
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{dep.status === 'running' ? 'Running...' : 'Deploy Now'}</span>
                </button>
                <button
                  disabled={dep.previousReleaseSha === 'none' || dep.status === 'running'}
                  onClick={() =>
                    requestConfirm({
                      title: `Rollback "${dep.appName}"?`,
                      description: `Reverts the active release from ${dep.lastReleaseSha} back to ${dep.previousReleaseSha} and reloads PM2 process "${dep.pm2Process}".`,
                      confirmLabel: 'Rollback Release',
                      onConfirm: () => rollbackDeployment(dep.id),
                    })
                  }
                  className={surface.btnSecondary}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Rollback</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Deployment History */}
      <section className={`rounded-xl overflow-hidden ${surface.panel}`}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <History className="h-4 w-4 text-slate-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Deployment History
          </h3>
        </div>
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
          {deploymentRuns.map((run) => (
            <div key={run.id} className="px-5 py-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {run.appName}{' '}
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    ({run.branch} @ {run.commitSha})
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span
                    className={`font-sans font-medium capitalize ${
                      run.status === 'success'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : run.status === 'rolled_back'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {run.status.replace('_', ' ')}
                  </span>
                  <span className="text-slate-400">{run.durationSecs}s</span>
                  <span className="text-slate-400">{formatRelativeTime(run.startedAt)}</span>
                </div>
              </div>
              <pre className="rounded-lg bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-300 overflow-x-auto">
                {run.log.join('\n')}
              </pre>
            </div>
          ))}
        </div>
      </section>

      {modalOpen && (
        <ModalPortal onClose={() => setModalOpen(false)}>
          <form onSubmit={handleCreate} className={`w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">New Deployment Target</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">App Name</label>
                <input value={form.appName} onChange={(e) => setForm({ ...form, appName: e.target.value })} placeholder="notify-worker" className={surface.input} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Server</label>
                  <select value={form.serverId} onChange={(e) => setForm({ ...form, serverId: e.target.value })} className={surface.input}>
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Branch</label>
                  <input value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} className={`font-mono ${surface.input}`} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Remote App Directory</label>
                <input value={form.appDir} onChange={(e) => setForm({ ...form, appDir: e.target.value })} className={`font-mono ${surface.input}`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Build Command</label>
                <input value={form.buildCommand} onChange={(e) => setForm({ ...form, buildCommand: e.target.value })} className={`font-mono ${surface.input}`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">PM2 Process Target</label>
                <input value={form.pm2Process} onChange={(e) => setForm({ ...form, pm2Process: e.target.value })} placeholder="notify-worker" className={`font-mono ${surface.input}`} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className={surface.btnSecondary}>Cancel</button>
              <button type="submit" className={surface.btnPrimary}>Save Target</button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
