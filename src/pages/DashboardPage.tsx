import { useState } from 'react';
import { AlertCircle, ArrowRight, ArrowUpRight, Play, RefreshCw, RotateCw, Square, Terminal } from 'lucide-react';
import { TelemetryChart } from '../components/TelemetryChart';
import { RadialGauge } from '../components/RadialGauge';
import { EmptyState } from '../components/EmptyState';
import { useBotStation } from '../stores/useBotStationStore';
import { formatRelativeTime, formatUptime, surface } from '../styles/theme';

export function DashboardPage() {
  const {
    activeServer,
    servers,
    sessionIds,
    lastErrorByServer,
    setActiveServerId,
    metrics,
    processes,
    notifications,
    deploymentRuns,
    setRoute,
    controlProcess,
    refreshServerData,
    setSelectedLogProcess,
    addTerminalTab,
    settings,
    t,
  } = useBotStation();

  const isId = settings.language === 'id';

  const [chartMetric, setChartMetric] = useState<'cpu' | 'memory' | 'network'>('cpu');

  if (!activeServer) {
    return (
      <EmptyState
        icon={Terminal}
        title={isId ? 'Belum ada server VPS' : 'No SSH servers configured'}
        description={
          isId
            ? 'Mulai dari kosong — tambahkan IP VPS, username, port, dan password/key untuk memantau server asli lewat SSH.'
            : 'Starts completely empty — add your VPS IP, username, port, and password/key to monitor your real server via SSH.'
        }
        actionLabel={t('srv.addServer')}
        onAction={() => setRoute('servers')}
      />
    );
  }

  const isConnected = Boolean(sessionIds[activeServer.id]);
  const lastErr = lastErrorByServer[activeServer.id];

  const series = metrics[activeServer.id] ?? [];
  const latest = series[series.length - 1];
  const nodeProcesses = processes.filter((p) => p.serverId === activeServer.id);
  const onlineCount = nodeProcesses.filter((p) => p.status === 'online').length;
  const erroredCount = nodeProcesses.filter((p) => p.status === 'errored').length;
  const cpuPct = latest ? latest.cpuPercent : 0;
  const memPct = latest ? (latest.memoryUsedGb / Math.max(1, latest.memoryTotalGb)) * 100 : 0;
  const diskPct = latest ? (latest.diskUsedGb / Math.max(1, latest.diskTotalGb)) * 100 : 0;
  const unreadAlerts = notifications.filter((n) => !n.read).slice(0, 4);
  const recentRuns = deploymentRuns.slice(0, 3);

  const statusTone = (status: string) => {
    if (status === 'online') return 'text-emerald-600 dark:text-[#bef264]';
    if (status === 'errored') return 'text-red-600 dark:text-red-400';
    return 'text-zinc-500 dark:text-zinc-400';
  };

  return (
    <div className="space-y-6">
      {/* Editorial Node Header (unboxed, clean architectural rhythm) */}
      <div className="flex flex-col gap-5 border-b border-zinc-900/[0.08] dark:border-white/[0.07] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-medium text-zinc-900 dark:text-zinc-200">{activeServer.region}</span>
            <span aria-hidden="true">/</span>
            <span>{activeServer.osInfo}</span>
            <span aria-hidden="true">/</span>
            <span
              className={`font-medium ${
                isConnected
                  ? 'text-emerald-700 dark:text-[#bef264]'
                  : activeServer.connectionState === 'unreachable'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {isConnected
                ? t('common.connected')
                : activeServer.connectionState === 'unreachable'
                ? isId ? 'Gagal terhubung' : 'Unreachable'
                : t('common.disconnected')}
            </span>
          </div>
          <h2
            className="mt-2.5 text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-zinc-950 dark:text-white truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {activeServer.name}
          </h2>
          <p className="mt-1.5 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {activeServer.username}@{activeServer.host}:{activeServer.port}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isConnected && (
            <button
              onClick={() => void refreshServerData(activeServer.id)}
              className={surface.btnSecondary}
              title={isId ? 'Refresh metrik asli dari VPS' : 'Refresh live VPS metrics'}
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => {
              addTerminalTab(activeServer.id);
              setRoute('terminal');
            }}
            className={surface.btnSecondary}
          >
            <Terminal className="h-4 w-4" />
            <span>{t('dash.openTerminal')}</span>
          </button>
          <button onClick={() => setRoute('deployments')} className={surface.btnPrimary}>
            <span>{t('dash.deploy')}</span>
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!isConnected && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {lastErr
                ? lastErr
                : isId
                ? `Belum ada sesi SSH aktif ke ${activeServer.name}. Hubungkan di menu Server untuk menampilkan metrik CPU/RAM/disk & PM2 asli.`
                : `No active SSH session to ${activeServer.name}. Connect on the Servers page to stream real metrics and PM2 processes.`}
            </span>
          </div>
          <button
            onClick={() => setRoute('servers')}
            className="font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            {isId ? 'Buka Server' : 'Open Servers'}
          </button>
        </div>
      )}

      {/* Unified Architectural Hairline Instrument Strip (no floating card soup) */}
      <div
        className={`grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x divide-zinc-900/[0.08] dark:divide-white/[0.07] rounded-xl overflow-hidden r2-stagger-1 ${surface.panel}`}
      >
        <div className="p-5 sm:border-r lg:border-r-0 sm:border-b lg:border-b-0 border-zinc-900/[0.08] dark:border-white/[0.07]">
          <RadialGauge
            percent={cpuPct}
            label={t('dash.cpu')}
            valueText={latest ? `${cpuPct.toFixed(1)}%` : '—'}
            subText={`${activeServer.cpuCores} vCPU · load ${latest ? latest.loadAvg[0].toFixed(2) : '—'}`}
            tone={cpuPct > 85 ? 'red' : cpuPct > 65 ? 'amber' : 'lime'}
          />
        </div>

        <div className="p-5 sm:border-b lg:border-b-0 border-zinc-900/[0.08] dark:border-white/[0.07]">
          <RadialGauge
            percent={memPct}
            label={t('dash.memory')}
            valueText={latest ? `${latest.memoryUsedGb.toFixed(1)} GB` : '—'}
            subText={`of ${latest ? `${latest.memoryTotalGb} GB` : '—'} · ${memPct.toFixed(0)}%`}
            tone={memPct > 88 ? 'red' : 'lime'}
          />
        </div>

        <div className="p-5 sm:border-r lg:border-r-0 border-zinc-900/[0.08] dark:border-white/[0.07]">
          <RadialGauge
            percent={diskPct}
            label={t('dash.disk')}
            valueText={`${diskPct.toFixed(0)}%`}
            subText={latest ? `${latest.diskUsedGb} / ${latest.diskTotalGb} GB` : '—'}
            tone={diskPct > 85 ? 'amber' : 'emerald'}
          />
        </div>

        <div className="flex flex-col justify-between gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {t('dash.processes')}
              </div>
              <div
                className="mt-1.5 text-[28px] leading-none font-bold tracking-[-0.03em] tabular-nums text-zinc-950 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {onlineCount} / {nodeProcesses.length}
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
              {erroredCount > 0 ? `${erroredCount} err` : 'ok'}
            </span>
          </div>
          <div className="space-y-2.5">
            <div className="flex items-center gap-1" aria-hidden="true">
              {nodeProcesses.slice(0, 12).map((p) => (
                <span
                  key={p.id}
                  className={`h-2 flex-1 rounded-[2px] ${
                    p.status === 'online'
                      ? 'bg-zinc-900 dark:bg-[#bef264]'
                      : p.status === 'errored'
                      ? 'bg-red-500'
                      : 'bg-zinc-300 dark:bg-white/[0.12]'
                  }`}
                />
              ))}
              {nodeProcesses.length === 0 && (
                <span className="h-2 flex-1 rounded-[2px] bg-zinc-200 dark:bg-white/[0.08]" />
              )}
            </div>
            <div className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              up {latest ? formatUptime(latest.uptimeSeconds) : '—'}
              {erroredCount > 0 ? (
                <span className="text-red-500"> · {erroredCount} errored</span>
              ) : (
                ' · nominal'
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Telemetry Canvas */}
      <section className={`rounded-xl p-5 sm:p-6 r2-stagger-2 ${surface.panel}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-5">
          <div>
            <h3
              className="text-base font-semibold tracking-tight text-zinc-950 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('dash.telemetry')}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              {chartMetric === 'network' && latest
                ? `RX ${latest.netRxKbps.toFixed(0)} KB/s · TX ${latest.netTxKbps.toFixed(0)} KB/s`
                : `${t('dash.telemetryHint')} · ${series.length} pts`}
            </p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-white/[0.05] p-1 self-start">
            {([
              ['cpu', 'CPU'],
              ['memory', 'Memory'],
              ['network', 'Network'],
            ] as const).map(([m, label]) => (
              <button
                key={m}
                onClick={() => setChartMetric(m)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                  chartMetric === m
                    ? 'bg-zinc-900 text-white dark:bg-[#bef264] dark:text-[#09090b]'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <TelemetryChart data={series} metric={chartMetric} height={240} />
      </section>

      {/* Unified Operational Split Deck */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-zinc-900/[0.08] dark:divide-white/[0.07] rounded-xl overflow-hidden r2-stagger-3 ${surface.panel}`}
      >
        {/* PM2 Processes */}
        <section className="lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-900/[0.07] dark:border-white/[0.06]">
            <h3
              className="text-sm font-semibold text-zinc-950 dark:text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t('dash.pm2Title')} {activeServer.name}
            </h3>
            <button
              onClick={() => setRoute('processes')}
              className="group inline-flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-[#bef264] hover:opacity-80 whitespace-nowrap shrink-0"
            >
              <span>{t('dash.manageAll')}</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>

          {nodeProcesses.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No PM2 processes registered on this server yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-900/[0.07] dark:border-white/[0.06] text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3">Process</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">CPU</th>
                    <th className="px-4 py-3 text-right">Memory</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900/[0.05] dark:divide-white/[0.05]">
                  {nodeProcesses.map((proc) => (
                    <tr
                      key={proc.id}
                      className="transition-colors duration-150 hover:bg-zinc-50 dark:hover:bg-white/[0.025]"
                    >
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => {
                            setSelectedLogProcess(proc.name);
                            setRoute('logs');
                          }}
                          className="font-mono text-sm font-medium text-zinc-900 dark:text-zinc-100 hover:underline text-left transition-colors"
                        >
                          {proc.name}
                        </button>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">
                          {proc.namespace} · {proc.mode}
                        </div>
                      </td>
                      <td className={`px-4 py-3.5 text-xs font-medium capitalize ${statusTone(proc.status)}`}>
                        {proc.status}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {proc.cpu.toFixed(1)}%
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                        {proc.memoryMb.toFixed(1)} MB
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {proc.status === 'online' ? (
                            <button
                              onClick={() => controlProcess(proc.id, 'stop')}
                              title="Stop process"
                              aria-label={`Stop ${proc.name}`}
                              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100 active:scale-90 transition-all"
                            >
                              <Square className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => controlProcess(proc.id, 'start')}
                              title="Start process"
                              aria-label={`Start ${proc.name}`}
                              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-emerald-600 dark:hover:bg-white/[0.08] dark:hover:text-[#bef264] active:scale-90 transition-all"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => controlProcess(proc.id, 'restart')}
                            title="Restart process"
                            aria-label={`Restart ${proc.name}`}
                            className="group rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-[#bef264] active:scale-90 transition-all"
                          >
                            <RotateCw className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-90" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Rail: Alerts & Fleet */}
        <div className="flex flex-col divide-y divide-zinc-900/[0.07] dark:divide-white/[0.06]">
          <section>
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-900/[0.07] dark:border-white/[0.06]">
              <h3
                className="text-sm font-semibold text-zinc-950 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('dash.unreadAlerts')}
              </h3>
              <button
                onClick={() => setRoute('notifications')}
                className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-[#bef264] whitespace-nowrap shrink-0"
              >
                {t('dash.viewAll')}
              </button>
            </div>
            {unreadAlerts.length === 0 ? (
              <p className="px-5 py-6 text-xs text-zinc-500 dark:text-zinc-400">
                {t('dash.noAlerts')}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-900/[0.05] dark:divide-white/[0.05]">
                {unreadAlerts.map((n) => (
                  <li key={n.id} className="px-5 py-3.5 transition-colors hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-medium capitalize ${
                          n.severity === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : n.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-zinc-600 dark:text-[#bef264]'
                        }`}
                      >
                        {n.severity}
                      </span>
                      <span className="text-xs text-zinc-400 font-mono tabular-nums">
                        {formatRelativeTime(n.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {n.title}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex-1">
            <div className="px-5 py-4 border-b border-zinc-900/[0.07] dark:border-white/[0.06]">
              <h3
                className="text-sm font-semibold text-zinc-950 dark:text-white"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('dash.fleetTitle')}
              </h3>
            </div>
            <ul className="divide-y divide-zinc-900/[0.05] dark:divide-white/[0.05]">
              {servers.map((srv) => (
                <li key={srv.id}>
                  <button
                    onClick={() => setActiveServerId(srv.id)}
                    className={`flex w-full items-center justify-between px-5 py-3 text-left text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-white/[0.03] ${
                      srv.id === activeServer.id ? 'bg-zinc-900/[0.04] dark:bg-white/[0.05]' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[13px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {srv.name}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">
                        {srv.region} · {srv.cpuCores} cores
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        sessionIds[srv.id]
                          ? 'text-emerald-700 dark:text-[#bef264]'
                          : 'text-zinc-400'
                      }`}
                    >
                      {sessionIds[srv.id] ? t('common.online') : t('common.offline')}
                    </span>
                  </button>
                </li>
              ))}
              {recentRuns.slice(0, 2).map((run) => (
                <li key={run.id} className="flex items-center justify-between gap-2 px-5 py-3 text-xs">
                  <span className="text-zinc-600 dark:text-zinc-400 truncate">
                    Deploy <span className="font-mono text-zinc-900 dark:text-zinc-100">{run.appName}</span> ({run.commitSha})
                  </span>
                  <span className="font-mono text-zinc-400 tabular-nums shrink-0">
                    {formatRelativeTime(run.startedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
