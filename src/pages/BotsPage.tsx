import { useState } from 'react';
import { Bot, Code2, Loader2, Pencil, Plus, Radio, Search, Square, Trash2, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ModalPortal } from '../components/ModalPortal';
import { sshListPm2, sshSftpRead } from '../services/sshApi';
import { useBotStation } from '../stores/useBotStationStore';
import { formatRelativeTime, surface } from '../styles/theme';
import type { Pm2Process, TelegramBot } from '../types';

interface RuntimeInspection {
  isTelegram: boolean;
  source: string;
  packageJson: string;
  packageError?: string;
  error?: string;
}

function redactTelegramTokens(content: string): string {
  return content.replace(/\b\d{5,}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED TELEGRAM BOT TOKEN]');
}

function parentPosixPath(path: string): string {
  const normalized = path.replace(/\/+$/, '');
  const separator = normalized.lastIndexOf('/');
  return separator <= 0 ? '/' : normalized.slice(0, separator);
}

function joinPosixPath(directory: string, file: string): string {
  return `${directory.replace(/\/+$/, '')}/${file}` || `/${file}`;
}

export function BotsPage() {
  const {
    bots,
    servers,
    processes,
    activeServerId,
    sessionIds,
    saveBot,
    deleteBot,
    toggleBotStatus,
    pingBot,
    requestConfirm,
  } = useBotStation();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TelegramBot | null>(null);
  const [scanServerId, setScanServerId] = useState(activeServerId || servers[0]?.id || '');
  const [discoveredProcesses, setDiscoveredProcesses] = useState<Pm2Process[]>([]);
  const [inspections, setInspections] = useState<Record<string, RuntimeInspection>>({});
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanComplete, setScanComplete] = useState(false);
  const [form, setForm] = useState({
    name: '',
    handle: '',
    serverId: activeServerId,
    pm2Process: '',
    mode: 'webhook' as 'webhook' | 'polling',
    webhookUrl: '',
    tokenStoredInVault: true,
    alertsEnabled: true,
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      handle: '',
      serverId: activeServerId || servers[0]?.id || '',
      pm2Process: '',
      mode: 'webhook',
      webhookUrl: '',
      tokenStoredInVault: true,
      alertsEnabled: true,
    });
    setModalOpen(true);
  };

  const openEdit = (bot: TelegramBot) => {
    setEditing(bot);
    setForm({
      name: bot.name,
      handle: bot.handle,
      serverId: bot.serverId,
      pm2Process: bot.pm2Process,
      mode: bot.mode,
      webhookUrl: bot.webhookUrl ?? '',
      tokenStoredInVault: bot.tokenStoredInVault,
      alertsEnabled: bot.alertsEnabled,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.handle.trim()) return;
    saveBot({
      id: editing?.id,
      name: form.name,
      handle: form.handle,
      serverId: form.serverId,
      pm2Process: form.pm2Process || 'bot-worker',
      mode: form.mode,
      webhookUrl: form.mode === 'webhook' ? form.webhookUrl : undefined,
      tokenStoredInVault: form.tokenStoredInVault,
      alertsEnabled: form.alertsEnabled,
    });
    setModalOpen(false);
  };

  const serverName = (id: string) => servers.find((s) => s.id === id)?.name ?? 'Unknown';

  const inspectProcess = async (
    sessionId: string,
    process: Pm2Process
  ): Promise<RuntimeInspection> => {
    if (!process.scriptPath) {
      return {
        isTelegram: false,
        source: '',
        packageJson: '',
        error: 'PM2 tidak menyediakan path entry script untuk proses ini.',
      };
    }

    try {
      const scriptPath = process.scriptPath.startsWith('/')
        ? process.scriptPath
        : joinPosixPath(process.cwd || '/', process.scriptPath);
      const source = await sshSftpRead(sessionId, scriptPath);
      const projectDir = process.cwd || parentPosixPath(scriptPath);
      const packagePath = joinPosixPath(projectDir, 'package.json');
      let packageContent = '';
      let packageError: string | undefined;
      try {
        packageContent = (await sshSftpRead(sessionId, packagePath)).content;
      } catch (error) {
        packageError = error instanceof Error ? error.message : String(error);
      }

      const telegramIndicators =
        /telegraf|node-telegram-bot-api|grammy|python-telegram-bot|aiogram|pyrogram|telebot|api\.telegram\.org/i;
      return {
        isTelegram: telegramIndicators.test(`${source.content}\n${packageContent}`),
        source: redactTelegramTokens(source.content),
        packageJson: redactTelegramTokens(packageContent),
        packageError,
      };
    } catch (error) {
      return {
        isTelegram: false,
        source: '',
        packageJson: '',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const handleRuntimeScan = async () => {
    const serverId = scanServerId;
    const sessionId = sessionIds[serverId];
    if (!sessionId) {
      setScanError('Hubungkan server terlebih dahulu untuk membaca proses PM2.');
      return;
    }

    setScanning(true);
    setScanError('');
    setScanComplete(false);
    setDiscoveredProcesses([]);
    setInspections({});
    try {
      const result = await sshListPm2(sessionId, serverId);
      setDiscoveredProcesses(result.processes);
      for (const process of result.processes) {
        const inspection = await inspectProcess(sessionId, process);
        setInspections((current) => ({
          ...current,
          [`${serverId}:${process.pmId}`]: inspection,
        }));
      }
      setScanComplete(true);
    } catch (error) {
      setScanError(error instanceof Error ? error.message : String(error));
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Telegram Bots
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Track bot handlers, linked PM2 processes, and update latency. Bot tokens live exclusively in Windows Credential Manager.
          </p>
        </div>
        <button onClick={openCreate} className={surface.btnPrimary}>
          <Plus className="h-4 w-4" />
          <span>Register Bot</span>
        </button>
      </div>

      <section className={`space-y-4 rounded-xl p-5 ${surface.panel}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Runtime PM2 discovery</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Baca entry script dan package.json tiap proses untuk mendeteksi bot Telegram. Source hanya ditampilkan, tidak diubah; token Telegram disamarkan.
            </p>
          </div>
          <div className="flex gap-2">
            <select
              value={scanServerId}
              onChange={(event) => setScanServerId(event.target.value)}
              className={surface.input}
              aria-label="Server untuk discovery PM2"
              disabled={scanning}
            >
              <option value="">Pilih server</option>
              {servers.map((server) => (
                <option key={server.id} value={server.id}>{server.name}</option>
              ))}
            </select>
            <button
              onClick={handleRuntimeScan}
              disabled={scanning || !scanServerId}
              className={surface.btnPrimary}
            >
              {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>{scanning ? 'Memindai…' : 'Scan PM2'}</span>
            </button>
          </div>
        </div>
        {scanError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {scanError}
          </p>
        )}
        {scanComplete && discoveredProcesses.length === 0 && (
          <p className="text-sm text-slate-500 dark:text-slate-400">Tidak ada proses PM2 pada server ini.</p>
        )}
        {discoveredProcesses.length > 0 && (
          <div className="space-y-3">
            {discoveredProcesses.map((process) => {
              const inspection = inspections[`${scanServerId}:${process.pmId}`];
              return (
                <article key={`${scanServerId}:${process.pmId}`} className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{process.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          inspection?.isTelegram
                            ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}>
                          {inspection?.isTelegram ? 'Telegram indicator' : inspection ? 'PM2 process' : 'Scanning files…'}
                        </span>
                      </div>
                      <p className="mt-1 break-all font-mono text-xs text-slate-500 dark:text-slate-400">
                        {process.scriptPath || 'Entry script tidak tersedia'}
                      </p>
                      {process.cwd && (
                        <p className="mt-0.5 break-all font-mono text-[11px] text-slate-400">cwd: {process.cwd}</p>
                      )}
                    </div>
                    <span className={`text-xs capitalize ${
                      process.status === 'online' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                    }`}>{process.status}</span>
                  </div>
                  {inspection?.error && (
                    <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">{inspection.error}</p>
                  )}
                  {inspection && !inspection.error && (
                    <details className="mt-3">
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-300">
                        <Code2 className="h-3.5 w-3.5" />
                        Lihat source entry dan package.json (read-only)
                      </summary>
                      <div className="mt-3 space-y-3">
                        <div>
                          <p className="mb-1 text-[11px] font-medium text-slate-500">Entry source</p>
                          <pre className="max-h-96 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] leading-relaxed text-slate-200">{inspection.source}</pre>
                        </div>
                        {inspection.packageJson ? (
                          <div>
                            <p className="mb-1 text-[11px] font-medium text-slate-500">package.json</p>
                            <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] leading-relaxed text-slate-200">{inspection.packageJson}</pre>
                          </div>
                        ) : inspection.packageError ? (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            package.json tidak dapat dibaca: {inspection.packageError}
                          </p>
                        ) : null}
                      </div>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {bots.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No bots registered"
          description="Link your Telegram bots to PM2 processes and track delivery health."
          actionLabel="Register Bot"
          onAction={openCreate}
        />
      ) : (
        <div className={`overflow-x-auto rounded-xl ${surface.panel}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Bot</th>
                <th className="px-4 py-3">Host &amp; Process</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Throughput</th>
                <th className="px-4 py-3 text-right">Latency</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {bots.map((bot) => (
                <tr key={bot.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-5 py-4">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{bot.name}</div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {bot.handle} · {bot.tokenStoredInVault ? 'Vault linked' : 'No token yet'}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-xs">
                    <div className="font-medium text-slate-700 dark:text-slate-300">{serverName(bot.serverId)}</div>
                    <div className="mt-0.5 font-mono text-slate-500 dark:text-slate-400">{bot.pm2Process}</div>
                  </td>
                  <td className="px-4 py-4 text-xs capitalize text-slate-600 dark:text-slate-300">
                    {bot.mode}
                  </td>
                  <td className="px-4 py-4 text-xs">
                    <div
                      className={`font-medium capitalize ${
                        bot.status === 'online'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {bot.status}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatRelativeTime(bot.lastUpdateAt)}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {bot.messagesPerMin} / min
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {bot.avgLatencyMs > 0 ? `${bot.avgLatencyMs} ms` : '—'}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button onClick={() => pingBot(bot.id)} className={surface.btnGhost} title="Ping bot">
                        <Radio className="h-3.5 w-3.5" />
                        <span>Ping</span>
                      </button>
                      <button
                        onClick={() => toggleBotStatus(bot.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        title={bot.status === 'online' ? 'Pause bot' : 'Resume bot'}
                        aria-label={bot.status === 'online' ? `Pause ${bot.name}` : `Resume ${bot.name}`}
                      >
                        <Square className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => openEdit(bot)}
                        aria-label={`Edit ${bot.name}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          requestConfirm({
                            title: `Remove bot ${bot.handle}?`,
                            description: 'Removes this bot link from EstebanZX and clears any vault token reference on desktop.',
                            confirmLabel: 'Remove Bot',
                            danger: true,
                            onConfirm: () => deleteBot(bot.id),
                          })
                        }
                        aria-label={`Delete ${bot.name}`}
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
                {editing ? 'Edit Telegram Bot' : 'Register Telegram Bot'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Display Name</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dispatch Assistant" className={surface.input} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Bot Handle</label>
                <input value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} placeholder="@my_ops_bot" className={`font-mono ${surface.input}`} />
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
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Delivery Mode</label>
                  <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as 'webhook' | 'polling' })} className={surface.input}>
                    <option value="webhook">Webhook</option>
                    <option value="polling">Long Polling</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Linked PM2 Process</label>
                <select value={form.pm2Process} onChange={(e) => setForm({ ...form, pm2Process: e.target.value })} className={surface.input}>
                  <option value="">Custom process</option>
                  {processes.filter((p) => p.serverId === form.serverId).map((p) => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>
              {form.mode === 'webhook' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Webhook HTTPS URL</label>
                  <input value={form.webhookUrl} onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })} placeholder="https://hooks.example.org/telegram" className={`font-mono ${surface.input}`} />
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={form.alertsEnabled}
                  onChange={(e) => setForm({ ...form, alertsEnabled: e.target.checked })}
                />
                Allow using this bot for server alert forwarding
              </label>
              <p className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                Never enter real Telegram bot tokens in browser preview mode. In the Tauri 2 desktop app, tokens are stored exclusively via the OS keyring.
              </p>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className={surface.btnSecondary}>Cancel</button>
              <button type="submit" className={surface.btnPrimary}>{editing ? 'Save Bot' : 'Register'}</button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
