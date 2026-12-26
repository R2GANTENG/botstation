import { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  PlugZap,
  Power,
  Server,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { ModalPortal } from '../components/ModalPortal';
import { useBotStation } from '../stores/useBotStationStore';
import { validateHost, validatePort, validateUsername } from '../services/validators';
import { isTauriRuntime } from '../services/tauriBridge';
import { formatRelativeTime, surface } from '../styles/theme';
import type { AuthMethod, ServerProfile } from '../types';

export function ServersPage() {
  const {
    servers,
    activeServerId,
    setActiveServerId,
    sessionIds,
    lastErrorByServer,
    saveServer,
    deleteServer,
    clearServerSecret,
    connectServer,
    disconnectServer,
    requestConfirm,
    settings,
    t,
  } = useBotStation();

  const isId = settings.language === 'id';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServerProfile | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [autoSavePassword, setAutoSavePassword] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Quick re-connect prompt when secret is not currently in server/session RAM
  const [connectPrompt, setConnectPrompt] = useState<ServerProfile | null>(null);
  const [promptSecret, setPromptSecret] = useState('');
  const [promptPassphrase, setPromptPassphrase] = useState('');
  const [promptErr, setPromptErr] = useState<string | null>(null);
  const [promptBusy, setPromptBusy] = useState(false);

  const [form, setForm] = useState({
    host: '',
    port: 22,
    username: '',
    password: '',
    privateKey: '',
    name: '',
    authMethod: 'password' as AuthMethod,
    keyPath: '',
    region: '',
    tagsText: '',
    cpuCores: 2,
  });

  const openCreate = () => {
    setEditing(null);
    setError(null);
    setShowPassword(false);
    setAutoSavePassword(true);
    setShowAdvanced(false);
    setForm({
      host: '',
      port: 22,
      username: '',
      password: '',
      privateKey: '',
      name: '',
      authMethod: 'password',
      keyPath: '',
      region: '',
      tagsText: '',
      cpuCores: 2,
    });
    setModalOpen(true);
  };

  const openEdit = (srv: ServerProfile) => {
    setEditing(srv);
    setError(null);
    setShowPassword(false);
    setAutoSavePassword(true);
    setShowAdvanced(srv.authMethod !== 'password');
    setForm({
      host: srv.host,
      port: srv.port,
      username: srv.username,
      password: '',
      privateKey: '',
      name: srv.name,
      authMethod: srv.authMethod,
      keyPath: srv.keyPath ?? '',
      region: srv.region,
      tagsText: srv.tags.join(', '),
      cpuCores: srv.cpuCores,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const hostErr = validateHost(form.host);
    if (hostErr) {
      return setError(isId ? 'Masukkan IP VPS atau domain yang valid.' : hostErr);
    }
    const portErr = validatePort(Number(form.port));
    if (portErr) {
      return setError(isId ? 'Port harus angka antara 1 sampai 65535.' : portErr);
    }
    const userErr = validateUsername(form.username);
    if (userErr) {
      return setError(
        isId ? 'Masukkan username VPS yang valid (contoh: root, ubuntu, deploy).' : userErr
      );
    }
    if (form.authMethod === 'password' && !editing?.hasSavedSecret && !form.password) {
      return setError(isId ? 'Masukkan password VPS terlebih dahulu.' : 'Please enter the VPS password.');
    }
    if (
      form.authMethod === 'key' &&
      !editing?.hasSavedSecret &&
      !form.privateKey.trim() &&
      !(isTauriRuntime() && form.keyPath.trim())
    ) {
      return setError(
        isId
          ? 'Tempel Private Key SSH atau isi lokasi file key untuk login.'
          : 'Paste an SSH private key or provide its file path.'
      );
    }

    const displayName = form.name.trim() || `${form.username.trim()}@${form.host.trim()}`;
    setSubmitting(true);
    const res = await saveServer({
      id: editing?.id,
      name: displayName,
      host: form.host.trim(),
      port: Number(form.port),
      username: form.username.trim(),
      authMethod: form.authMethod,
      keyPath: form.authMethod === 'key' ? form.keyPath : undefined,
      region: form.region.trim() || 'VPS',
      cpuCores: Number(form.cpuCores) || 1,
      tags: form.tagsText
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      secretValue: form.password || undefined,
      privateKey: form.authMethod === 'key' ? form.privateKey.trim() || undefined : undefined,
      saveSecretInSession: autoSavePassword,
      connectNow: true,
    });
    setSubmitting(false);

    if (!res.connected && res.error) {
      // Keep modal open so the user clearly sees the real SSH error (never fakes success!).
      setEditing((prev) =>
        prev
          ? prev
          : {
              id: res.id,
              name: displayName,
              host: form.host.trim(),
              port: Number(form.port),
              username: form.username.trim(),
              authMethod: form.authMethod,
              keyPath: form.authMethod === 'key' ? form.keyPath : undefined,
              hasSavedSecret: autoSavePassword && Boolean(form.password || form.privateKey.trim()),
              region: form.region.trim() || 'VPS',
              tags: form.tagsText.split(',').map((tag) => tag.trim()).filter(Boolean),
              hostFingerprint: 'Belum diverifikasi',
              connectionState: 'unreachable',
              osInfo: 'Belum terhubung',
              cpuCores: Number(form.cpuCores) || 1,
              createdAt: new Date().toISOString(),
            }
      );
      setError(res.error);
      return;
    }

    setModalOpen(false);
  };

  const handleConnectClick = async (srv: ServerProfile) => {
    if (sessionIds[srv.id]) {
      setBusyId(srv.id);
      await disconnectServer(srv.id);
      setBusyId(null);
      return;
    }

    if (
      srv.hasSavedSecret ||
      srv.authMethod === 'agent' ||
      (isTauriRuntime() && srv.authMethod === 'key' && Boolean(srv.keyPath))
    ) {
      setBusyId(srv.id);
      const res = await connectServer(srv.id);
      setBusyId(null);
      if (!res.ok && res.error && res.error.includes('Masukkan')) {
        setConnectPrompt(srv);
        setPromptSecret('');
        setPromptPassphrase('');
        setPromptErr(null);
      }
      return;
    }

    setConnectPrompt(srv);
    setPromptSecret('');
    setPromptPassphrase('');
    setPromptErr(null);
  };

  const handlePromptConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectPrompt) return;
    if (!promptSecret.trim()) {
      setPromptErr(
        connectPrompt.authMethod === 'key'
          ? isId ? 'Tempel SSH Private Key.' : 'Paste your SSH Private Key.'
          : isId ? 'Masukkan password VPS.' : 'Enter the VPS password.'
      );
      return;
    }
    setPromptBusy(true);
    setPromptErr(null);
    const res = await connectServer(
      connectPrompt.id,
      connectPrompt.authMethod === 'key'
        ? { privateKey: promptSecret.trim(), passphrase: promptPassphrase || undefined }
        : { password: promptSecret }
    );
    setPromptBusy(false);
    if (!res.ok) {
      setPromptErr(res.error ?? 'Koneksi SSH gagal.');
      return;
    }
    setConnectPrompt(null);
  };

  const handleDelete = (srv: ServerProfile) => {
    requestConfirm({
      title: isId ? `Hapus server "${srv.name}"?` : `Delete server "${srv.name}"?`,
      description: isId
        ? 'Profil koneksi SSH akan dihapus dan sesi aktif diputus. Server VPS asli tidak terpengaruh.'
        : 'This removes the SSH profile and disconnects any active session. Remote servers are not affected.',
      confirmLabel: isId ? 'Hapus Server' : 'Delete Server',
      danger: true,
      requireText: settings.requireTypeConfirmForServerDelete ? srv.name : undefined,
      onConfirm: () => deleteServer(srv.id),
    });
  };

  const handleClearSecret = (srv: ServerProfile) => {
    clearServerSecret(srv.id);
    setEditing((prev) => (prev && prev.id === srv.id ? { ...prev, hasSavedSecret: false } : prev));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-100"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {t('srv.title')}
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {isId
              ? 'Daftar server dimulai kosong. Tambahkan IP VPS, port, username, dan password/key untuk koneksi SSH nyata.'
              : 'Starts completely empty. Add your VPS IP, port, username, and password/key for a real SSH connection.'}
          </p>
        </div>
        <button onClick={openCreate} className={`${surface.btnPrimary} whitespace-nowrap shrink-0`}>
          <Plus className="h-4 w-4" />
          <span>{t('srv.addServer')}</span>
        </button>
      </div>

      {servers.length === 0 ? (
        <EmptyState
          icon={Server}
          title={isId ? 'Belum ada server VPS' : 'No VPS servers yet'}
          description={
            isId
              ? 'Tambahkan server VPS asli kamu untuk tes koneksi SSH, pantau CPU/RAM/disk real-time, kelola PM2, terminal, dan SFTP.'
              : 'Add your real VPS to test live SSH connections, monitor real metrics, manage PM2, terminal, and SFTP.'
          }
          actionLabel={t('srv.addServer')}
          onAction={openCreate}
        />
      ) : (
        <div className={`overflow-x-auto rounded-xl ${surface.panel}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 dark:border-white/[0.06] text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3">{isId ? 'Profil Host' : 'Host Profile'}</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">{isId ? 'Autentikasi & Host Key' : 'Auth & Host Key'}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">{isId ? 'Aksi' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/80 dark:divide-white/[0.05]">
              {servers.map((srv) => {
                const isConnected = Boolean(sessionIds[srv.id]);
                const lastErr = lastErrorByServer[srv.id];
                return (
                  <tr
                    key={srv.id}
                    className={`transition-colors hover:bg-zinc-50 dark:hover:bg-white/[0.03] ${
                      srv.id === activeServerId ? 'bg-zinc-900/[0.03] dark:bg-white/[0.035]' : ''
                    }`}
                  >
                    <td className="px-5 py-4 align-top">
                      <button
                        onClick={() => setActiveServerId(srv.id)}
                        className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline text-left"
                      >
                        {srv.name}
                      </button>
                      <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {srv.region}
                        {srv.osInfo && srv.osInfo !== 'Belum terhubung' ? ` · ${srv.osInfo}` : ''}
                      </div>
                      {lastErr && !isConnected && (
                        <div className="mt-2 flex items-start gap-1.5 max-w-sm rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-red-700 dark:text-red-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <span>{lastErr}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top font-mono text-xs tabular-nums text-zinc-700 dark:text-zinc-300">
                      <div>
                        {srv.username}@{srv.host}:{srv.port}
                      </div>
                      {srv.username === 'root' && (
                        <div className="mt-1 flex items-center gap-1 font-sans text-amber-600 dark:text-amber-400">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>{isId ? 'Disarankan pakai user non-root' : 'Consider a non-root deploy user'}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-zinc-700 dark:text-zinc-300">
                        <span>
                          {srv.authMethod === 'key'
                            ? 'SSH Key'
                            : srv.authMethod === 'agent'
                            ? 'SSH Agent'
                            : 'Password'}
                        </span>
                        {srv.hasSavedSecret && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-[#bef264]">
                            <Lock className="h-3 w-3" />
                            {t('srv.vaultSaved')}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 max-w-[210px] truncate font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                        {srv.hostFingerprint}
                      </div>
                    </td>
                    <td className="px-4 py-4 align-top text-xs">
                      <div
                        className={`font-medium ${
                          isConnected
                            ? 'text-emerald-600 dark:text-[#bef264]'
                            : srv.connectionState === 'unreachable'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {isConnected
                          ? t('common.connected')
                          : srv.connectionState === 'unreachable'
                          ? isId ? 'Gagal terhubung' : 'Unreachable'
                          : t('common.disconnected')}
                      </div>
                      {srv.lastConnectedAt && (
                        <div className="mt-0.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                          {formatRelativeTime(srv.lastConnectedAt)}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 align-top text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => handleConnectClick(srv)}
                          disabled={busyId === srv.id}
                          className={surface.btnGhost}
                          title={isConnected ? 'Disconnect SSH' : 'Connect SSH'}
                        >
                          {busyId === srv.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isConnected ? (
                            <Power className="h-3.5 w-3.5 text-red-500" />
                          ) : (
                            <PlugZap className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {busyId === srv.id
                              ? isId ? 'Menghubungkan...' : 'Connecting...'
                              : isConnected
                              ? isId ? 'Putus' : 'Disconnect'
                              : isId ? 'Hubungkan' : 'Connect'}
                          </span>
                        </button>
                        <button
                          onClick={() => openEdit(srv)}
                          aria-label={`Edit ${srv.name}`}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(srv)}
                          aria-label={`Delete ${srv.name}`}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Server Modal */}
      {modalOpen && (
        <ModalPortal onClose={() => !submitting && setModalOpen(false)}>
          <form
            onSubmit={handleSubmit}
            className={`w-full max-w-md rounded-xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3
                  className="text-base font-semibold text-zinc-950 dark:text-zinc-100"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {editing ? t('srv.editTitle') : t('srv.addTitle')}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {isId
                    ? 'Akan langsung mencoba koneksi SSH nyata ke VPS kamu.'
                    : 'Immediately attempts a real SSH handshake to your VPS.'}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                aria-label={t('common.close')}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {isId ? 'IP VPS / Host' : 'VPS IP / Host'}
                  </label>
                  <input
                    value={form.host}
                    onChange={(e) => setForm({ ...form, host: e.target.value })}
                    placeholder="103.150.xxx.xxx"
                    autoFocus
                    className={`font-mono ${surface.input}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Port
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
                    placeholder="22"
                    className={`font-mono ${surface.input}`}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  {isId ? 'Username VPS' : 'VPS Username'}
                </label>
                <input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="root"
                  autoComplete="username"
                  className={`font-mono ${surface.input}`}
                />
              </div>

              {form.authMethod === 'key' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    SSH Private Key (OpenSSH / PEM)
                  </label>
                  <textarea
                    value={form.privateKey}
                    onChange={(e) => setForm({ ...form, privateKey: e.target.value })}
                    rows={4}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                    className={`${surface.input} font-mono text-[11px]`}
                  />
                </div>
              )}

              {isTauriRuntime() && form.authMethod === 'key' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {isId ? 'Lokasi file SSH Private Key di komputer ini' : 'Local SSH private-key file path'}
                  </label>
                  <input
                    value={form.keyPath}
                    onChange={(e) => setForm({ ...form, keyPath: e.target.value })}
                    placeholder="C:\Users\you\.ssh\id_ed25519"
                    className={`${surface.input} font-mono text-xs`}
                  />
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {isId
                      ? 'Tauri memakai file key lokal; key yang ditempel hanya didukung di browser.'
                      : 'Tauri uses a local key file; pasted key text is supported in browser mode only.'}
                  </p>
                </div>
              )}

              {(form.authMethod === 'password' || form.authMethod === 'key') && (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      <KeyRound className="h-3.5 w-3.5 text-zinc-500 dark:text-[#bef264]" />
                      <span>
                        {form.authMethod === 'password'
                          ? isId ? 'Password VPS' : 'VPS Password'
                          : t('srv.keyPassphrase')}
                      </span>
                    </label>
                    {editing?.hasSavedSecret && (
                      <button
                        type="button"
                        onClick={() => handleClearSecret(editing)}
                        className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        {t('srv.clearPassword')}
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder={
                        editing?.hasSavedSecret
                          ? '••••••••••••'
                          : isId ? 'Masukkan password VPS' : 'Enter VPS password'
                      }
                      className={`${surface.input} pr-10 font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <label className="mt-2.5 flex items-start gap-2 cursor-pointer text-xs text-zinc-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={autoSavePassword}
                      onChange={(e) => setAutoSavePassword(e.target.checked)}
                      className="mt-0.5 rounded border-zinc-300 accent-zinc-900 dark:accent-[#bef264]"
                    />
                    <span>{t('srv.autoSavePassword')}</span>
                  </label>
                </div>
              )}

              {form.username.trim() === 'root' && (
                <p className="flex items-center gap-2 text-[11px] text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>{t('srv.rootWarn')}</span>
                </p>
              )}
            </div>

            {/* Collapsible advanced options */}
            <div className="border-t border-zinc-200 dark:border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 transition-colors"
              >
                <span>{isId ? 'Opsi lanjutan (opsional)' : 'Advanced options (optional)'}</span>
                {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showAdvanced && (
                <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      {isId ? 'Nama Label Server (otomatis jika kosong)' : 'Display Name (auto if blank)'}
                    </label>
                    <input
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder={
                        form.host.trim()
                          ? `${form.username.trim() || 'root'}@${form.host.trim()}`
                          : 'e.g., vps-bot-01'
                      }
                      className={surface.input}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      {isId ? 'Metode Login SSH' : 'Authentication Method'}
                    </label>
                    <select
                      value={form.authMethod}
                      onChange={(e) =>
                        setForm({ ...form, authMethod: e.target.value as AuthMethod, password: '', privateKey: '' })
                      }
                      className={surface.input}
                    >
                      <option value="password">{isId ? 'Password VPS' : 'VPS Password'}</option>
                      <option value="key">SSH Private Key</option>
                      <option value="agent">SSH Agent</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      Region / Lokasi
                    </label>
                    <input
                      value={form.region}
                      onChange={(e) => setForm({ ...form, region: e.target.value })}
                      placeholder="Singapore"
                      className={surface.input}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      {isId ? 'Tag (pisahkan koma)' : 'Tags (comma separated)'}
                    </label>
                    <input
                      value={form.tagsText}
                      onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                      placeholder="production, bot"
                      className={surface.input}
                    />
                  </div>
                </div>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t('srv.previewVaultNote')}
            </p>

            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className={surface.btnSecondary}
              >
                {t('common.cancel')}
              </button>
              <button type="submit" disabled={submitting} className={surface.btnPrimary}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>
                  {submitting
                    ? isId ? 'Menghubungkan SSH...' : 'Connecting SSH...'
                    : editing
                    ? isId ? 'Simpan & Hubungkan' : 'Save & Connect'
                    : isId ? 'Simpan & Hubungkan' : 'Save & Connect'}
                </span>
              </button>
            </div>
          </form>
        </ModalPortal>
      )}

      {/* Quick Re-Connect Secret Prompt */}
      {connectPrompt && (
        <ModalPortal onClose={() => !promptBusy && setConnectPrompt(null)}>
          <form
            onSubmit={handlePromptConnect}
            className={`w-full max-w-sm rounded-xl p-6 shadow-2xl space-y-4 r2-modal-enter ${surface.panel}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                  {isId ? 'Hubungkan SSH' : 'Connect SSH'}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                  {connectPrompt.username}@{connectPrompt.host}:{connectPrompt.port}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectPrompt(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {promptErr && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{promptErr}</span>
              </div>
            )}

            {connectPrompt.authMethod === 'key' ? (
              <>
                <textarea
                  value={promptSecret}
                  onChange={(e) => setPromptSecret(e.target.value)}
                  rows={4}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  className={`${surface.input} font-mono text-[11px]`}
                  autoFocus
                />
                <input
                  type="password"
                  value={promptPassphrase}
                  onChange={(e) => setPromptPassphrase(e.target.value)}
                  placeholder={t('srv.keyPassphrase')}
                  className={`${surface.input} font-mono`}
                />
              </>
            ) : (
              <input
                type="password"
                value={promptSecret}
                onChange={(e) => setPromptSecret(e.target.value)}
                placeholder={isId ? 'Masukkan password VPS' : 'Enter VPS password'}
                className={`${surface.input} font-mono`}
                autoFocus
              />
            )}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConnectPrompt(null)} className={surface.btnSecondary}>
                {t('common.cancel')}
              </button>
              <button type="submit" disabled={promptBusy} className={surface.btnPrimary}>
                {promptBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{promptBusy ? (isId ? 'Menghubungkan...' : 'Connecting...') : isId ? 'Hubungkan' : 'Connect'}</span>
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
