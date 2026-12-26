import { useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Info,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useBotStation } from '../stores/useBotStationStore';
import {
  buildOtpAuthUri,
  formatSecretGrouped,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from '../services/cryptoAuth';
import { formatRelativeTime, surface } from '../styles/theme';

const BUILD_COMMANDS = [
  { label: 'Install dependencies', cmd: 'npm install && npm install --save-dev @tauri-apps/cli@^2' },
  { label: 'Run Rust unit tests', cmd: 'cargo test --manifest-path src-tauri/Cargo.toml' },
  { label: 'Type-check frontend', cmd: 'npm run lint' },
  { label: 'Run Windows desktop dev', cmd: 'npm run tauri:dev' },
  { label: 'Build NSIS & MSI installers', cmd: 'npm run tauri:build' },
];

const PHASES = [
  { phase: 'Phase 1', scope: 'Tauri 2 foundation, layout, sidebar, dashboard, SQLite schema, SSH profiles' },
  { phase: 'Phase 2', scope: 'SSH2 transport, VPS telemetry, PM2 jlist & lifecycle controls' },
  { phase: 'Phase 3', scope: 'Multi-tab terminal, live logs with secret redaction, Telegram bots, API prober' },
  { phase: 'Phase 4', scope: 'Path-confined SFTP manager, deployments & rollback, alert rules, settings' },
  { phase: 'Phase 5', scope: 'Security policy, unit tests, strict CSP, Windows installer config, GitHub Actions CI' },
];

export function SettingsPage() {
  const {
    settings,
    updateSettings,
    auditLogs,
    resetWorkspace,
    requestConfirm,
    t,
    account,
    createLocalAccount,
    lockApp,
    removeLocalAccount,
    enableTotp2fa,
    disableTotp2fa,
    notifyToast,
  } = useBotStation();

  const isId = settings.language === 'id';

  const [tab, setTab] = useState<'general' | 'account' | 'security' | 'build'>('general');

  // Local account registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regLoading, setRegLoading] = useState(false);

  // TOTP Authenticator setup state
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string | null>(null);
  const [totpRecovery, setTotpRecovery] = useState<string[]>([]);
  const [totpInput, setTotpInput] = useState('');
  const [totpError, setTotpError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'secret' | 'recovery' | null>(null);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    if (regPassword !== regConfirm) {
      setRegError(isId ? 'Konfirmasi password tidak cocok.' : 'Passwords do not match.');
      return;
    }
    setRegLoading(true);
    try {
      const err = await createLocalAccount(regName, regEmail, regPassword);
      if (err) {
        setRegError(err);
        return;
      }
      setRegName('');
      setRegEmail('');
      setRegPassword('');
      setRegConfirm('');
    } finally {
      setRegLoading(false);
    }
  };

  const handleStartTotpSetup = async () => {
    if (!account) return;
    setTotpError(null);
    setTotpInput('');
    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri(account.email, secret, 'EstebanZX');
    const codes = generateRecoveryCodes(6);
    const dataUrl = await QRCode.toDataURL(uri, {
      width: 184,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    setTotpSecret(secret);
    setTotpQrDataUrl(dataUrl);
    setTotpRecovery(codes);
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpSecret) return;
    setTotpError(null);
    const ok = await verifyTotpCode(totpSecret, totpInput);
    if (!ok) {
      setTotpError(
        isId
          ? 'Kode 6 digit belum cocok. Pastikan waktu HP akurat dan coba kode terbaru.'
          : 'Code did not match. Ensure your device clock is accurate and try the latest 6-digit code.'
      );
      return;
    }
    await enableTotp2fa(totpSecret, totpRecovery);
    setTotpSecret(null);
    setTotpQrDataUrl(null);
    setTotpRecovery([]);
    setTotpInput('');
  };

  const handleCopy = async (kind: 'secret' | 'recovery', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      notifyToast('info', isId ? 'Disalin ke clipboard.' : 'Copied to clipboard.');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      notifyToast('warning', isId ? 'Gagal menyalin otomatis.' : 'Clipboard copy unavailable.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {t('set.title')}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t('set.subtitle')}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] p-1 self-start">
          {([
            ['general', t('set.tab.general')],
            ['account', t('set.tab.account')],
            ['security', t('set.tab.security')],
            ['build', t('set.tab.build')],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'general' && (
        <div className={`rounded-2xl divide-y divide-slate-200 dark:divide-white/[0.06] ${surface.panel}`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <Globe className="mt-0.5 h-4 w-4 text-blue-500 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('set.language')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('set.languageDesc')}
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] p-1 self-start">
              {([
                ['id', 'Bahasa Indonesia'],
                ['en', 'English'],
              ] as const).map(([lang, label]) => (
                <button
                  key={lang}
                  onClick={() => updateSettings({ language: lang })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.language === lang
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-blue-600/25 dark:text-blue-200'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('set.appearance')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('set.appearanceDesc')}</p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] p-1 self-start">
              {([
                ['dark', t('chrome.dark')],
                ['light', t('chrome.light')],
              ] as const).map(([themeId, label]) => (
                <button
                  key={themeId}
                  onClick={() => updateSettings({ theme: themeId })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    settings.theme === themeId
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('set.pollInterval')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('set.pollIntervalDesc')}</p>
            </div>
            <select
              value={settings.pollIntervalSecs}
              onChange={(e) => updateSettings({ pollIntervalSecs: Number(e.target.value) })}
              className={`${surface.input} sm:w-44`}
            >
              <option value={3}>{isId ? 'Setiap 3 detik' : 'Every 3 seconds'}</option>
              <option value={5}>{isId ? 'Setiap 5 detik' : 'Every 5 seconds'}</option>
              <option value={10}>{isId ? 'Setiap 10 detik' : 'Every 10 seconds'}</option>
              <option value={30}>{isId ? 'Setiap 30 detik' : 'Every 30 seconds'}</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('set.terminalFont')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('set.terminalFontDesc')}</p>
            </div>
            <input
              type="number"
              min={11}
              max={18}
              value={settings.terminalFontSize}
              onChange={(e) => updateSettings({ terminalFontSize: Number(e.target.value) })}
              className={`${surface.input} font-mono sm:w-28`}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('set.terminalWrap')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('set.terminalWrapDesc')}</p>
            </div>
            <input
              type="checkbox"
              checked={settings.terminalWordWrap}
              onChange={(e) => updateSettings({ terminalWordWrap: e.target.checked })}
              className="accent-blue-600"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('set.resetTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('set.resetDesc')}</p>
            </div>
            <button
              onClick={() =>
                requestConfirm({
                  title: isId ? 'Reset workspace ke awal?' : 'Reset workspace to defaults?',
                  description: isId
                    ? 'Menghapus profil, proses, bot, akun lokal, dan log yang tersimpan di browser ini.'
                    : 'Removes locally edited profiles, processes, bots, local account, and logs stored in your browser.',
                  confirmLabel: t('set.resetBtn'),
                  danger: true,
                  onConfirm: resetWorkspace,
                })
              }
              className={`${surface.btnSecondary} whitespace-nowrap shrink-0`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('set.resetBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'account' && (
        <div className="space-y-6">
          {/* Account Section */}
          {!account ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <form
                onSubmit={handleCreateAccount}
                className={`lg:col-span-2 rounded-2xl p-6 space-y-4 ${surface.panel}`}
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <h3
                      className="text-base font-semibold text-slate-900 dark:text-slate-100"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {t('auth.localTitle')}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {t('auth.localDesc')}
                    </p>
                  </div>
                </div>

                {regError && (
                  <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
                    {regError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('auth.nameLabel')}
                    </label>
                    <input
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Raka"
                      className={surface.input}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('auth.emailLabel')}
                    </label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="kamu@gmail.com"
                      className={surface.input}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('auth.passwordLabel')}
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPass ? 'text' : 'password'}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Min. 6 karakter"
                        className={`${surface.input} pr-10`}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPass((v) => !v)}
                        aria-label={showRegPass ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showRegPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      {t('auth.confirmPassword')}
                    </label>
                    <input
                      type={showRegPass ? 'text' : 'password'}
                      value={regConfirm}
                      onChange={(e) => setRegConfirm(e.target.value)}
                      placeholder="••••••••"
                      className={surface.input}
                      required
                    />
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={regLoading}
                    className={surface.btnPrimary}
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>{regLoading ? '...' : t('auth.setupAccount')}</span>
                  </button>
                </div>
              </form>

              <div className={`rounded-2xl p-5 space-y-3 ${surface.panel}`}>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Info className="h-4 w-4 text-blue-500 shrink-0" />
                  <span>{t('auth.googleNoteTitle')}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {t('auth.googleNoteDesc')}
                </p>
                <div className="border-t border-slate-200 dark:border-white/[0.06] pt-3 text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Setelah membuat akun lokal, kamu bisa langsung mengaktifkan QR Authenticator 2FA (Google Authenticator / Authy) di bawah.'
                    : 'After creating a local account, you can immediately enable QR Authenticator 2FA (Google Authenticator / Authy) below.'}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className={`rounded-2xl p-6 space-y-5 ${surface.panel}`}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <UserCheck className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {account.displayName}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {account.email}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={lockApp} className={surface.btnSecondary}>
                      <Lock className="h-3.5 w-3.5" />
                      <span>{t('auth.lockNow')}</span>
                    </button>
                    <button
                      onClick={() =>
                        requestConfirm({
                          title: isId ? 'Hapus akun lokal?' : 'Remove local account?',
                          description: isId
                            ? 'Kunci login dan 2FA akan dihapus dari browser ini. Data profil server tetap aman.'
                            : 'This removes local sign-in and 2FA lock from this browser. Server profiles remain intact.',
                          confirmLabel: t('auth.signOut'),
                          danger: true,
                          onConfirm: removeLocalAccount,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('auth.signOut')}</span>
                    </button>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-white/[0.06] pt-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {t('auth.lockOnStart')}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {isId
                        ? 'Menampilkan layar login saat EstebanZX dibuka ulang.'
                        : 'Shows the lock screen whenever EstebanZX is reloaded.'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.appLockEnabled}
                    onChange={(e) => updateSettings({ appLockEnabled: e.target.checked })}
                    className="accent-blue-600"
                  />
                </label>
              </div>

              {/* Real TOTP 2FA Authenticator Card */}
              <div className={`rounded-2xl p-6 space-y-5 ${surface.panel}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                      <Smartphone className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className="text-base font-semibold text-slate-900 dark:text-slate-100"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {t('auth.totpTitle')}
                        </h3>
                        <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                          · {t('common.recommended')}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {t('auth.totpDesc')}
                      </p>
                    </div>
                  </div>

                  <div className="text-xs font-semibold shrink-0">
                    {account.totpEnabled ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="h-4 w-4" />
                        {t('auth.totpEnabled')}
                      </span>
                    ) : (
                      <span className="text-slate-400">{t('auth.totpDisabled')}</span>
                    )}
                  </div>
                </div>

                {account.totpEnabled ? (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 dark:border-white/[0.06] pt-4">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {isId
                        ? `TOTP aktif · ${account.recoveryCodeHashes.length} kode pemulihan tersisa.`
                        : `TOTP active · ${account.recoveryCodeHashes.length} recovery codes remaining.`}
                    </p>
                    <button
                      onClick={() =>
                        requestConfirm({
                          title: isId ? 'Nonaktifkan Authenticator 2FA?' : 'Disable Authenticator 2FA?',
                          description: isId
                            ? 'Setelah dinonaktifkan, login hanya memerlukan email dan password.'
                            : 'After disabling, unlocking will only require your email and password.',
                          confirmLabel: t('auth.totpDisable'),
                          danger: true,
                          onConfirm: disableTotp2fa,
                        })
                      }
                      className={surface.btnSecondary}
                    >
                      {t('auth.totpDisable')}
                    </button>
                  </div>
                ) : totpSecret && totpQrDataUrl ? (
                  <form
                    onSubmit={handleVerifyTotp}
                    className="border-t border-slate-200 dark:border-white/[0.06] pt-5 space-y-5"
                  >
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {t('auth.totpScan')}
                    </p>

                    <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                      <div className="shrink-0 self-start rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200">
                        <img
                          src={totpQrDataUrl}
                          alt="Authenticator TOTP QR code"
                          className="h-[184px] w-[184px]"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-4">
                        <div>
                          <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            Secret Key (Manual Entry)
                          </div>
                          <div className="flex items-center gap-2">
                            <code className="flex-1 truncate rounded-lg bg-slate-100 dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100">
                              {formatSecretGrouped(totpSecret)}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopy('secret', totpSecret)}
                              className={surface.btnSecondary}
                            >
                              {copiedKey === 'secret' ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {t('auth.totpRecoveryTitle')}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy('recovery', totpRecovery.join('\n'))}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {copiedKey === 'recovery' ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{isId ? 'Salin semua' : 'Copy all'}</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {totpRecovery.map((code) => (
                              <code
                                key={code}
                                className="rounded-md bg-slate-100 dark:bg-slate-900 px-2 py-1 text-center font-mono text-[11px] text-slate-700 dark:text-slate-300"
                              >
                                {code}
                              </code>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {totpError && (
                      <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
                        {totpError}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                      <div className="flex-1 max-w-xs">
                        <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                          {t('auth.totpCodeLabel')}
                        </label>
                        <div className="relative">
                          <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={totpInput}
                            onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, ''))}
                            placeholder="123456"
                            className={`${surface.input} pl-9 font-mono tracking-widest`}
                            required
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="submit" className={surface.btnPrimary}>
                          {t('auth.totpVerify')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTotpSecret(null);
                            setTotpQrDataUrl(null);
                            setTotpRecovery([]);
                            setTotpError(null);
                          }}
                          className={surface.btnSecondary}
                        >
                          {t('common.cancel')}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <div className="border-t border-slate-200 dark:border-white/[0.06] pt-4">
                    <button onClick={handleStartTotpSetup} className={surface.btnPrimary}>
                      <Smartphone className="h-4 w-4" />
                      <span>{t('auth.totpEnable')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-6">
          <div className={`rounded-2xl divide-y divide-slate-200 dark:divide-white/[0.06] ${surface.panel}`}>
            <div className="flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isId ? 'Verifikasi Ketat Host Key SSH' : 'Strict SSH Host Key Verification'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Menolak koneksi jika fingerprint SHA-256 server berubah.'
                    : 'Reject connections if a pinned SHA-256 fingerprint changes.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.strictHostKeyCheck}
                onChange={(e) => updateSettings({ strictHostKeyCheck: e.target.checked })}
                className="accent-blue-600"
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isId ? 'Wajib Ketik Nama Saat Hapus Server' : 'Require Type-to-Confirm on Server Delete'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Mencegah penghapusan profil server SSH secara tidak sengaja.'
                    : 'Prevents accidental removal of SSH server profiles.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.requireTypeConfirmForServerDelete}
                onChange={(e) => updateSettings({ requireTypeConfirmForServerDelete: e.target.checked })}
                className="accent-blue-600"
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isId ? 'Sensor Rahasia di Live Log' : 'Redact Secrets in Live Logs'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Menyamarkan pola token/password sebelum ditampilkan.'
                    : 'Masks token/password patterns before displaying log lines.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.redactSensitiveLogs}
                onChange={(e) => updateSettings({ redactSensitiveLogs: e.target.checked })}
                className="accent-blue-600"
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isId ? 'Izinkan Probe API Loopback' : 'Allow Loopback API Probes'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Endpoint metadata cloud tetap selalu diblokir.'
                    : 'Cloud metadata endpoints remain blocked unconditionally.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.allowPrivateApiProbes}
                onChange={(e) => updateSettings({ allowPrivateApiProbes: e.target.checked })}
                className="accent-blue-600"
              />
            </div>
          </div>

          <section className={`rounded-2xl overflow-hidden ${surface.panel}`}>
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/[0.06] px-5 py-4">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isId ? 'Log Audit Keamanan Lokal' : 'Local Security Audit Log'}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-white/[0.06] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-2.5">{isId ? 'Waktu' : 'Time'}</th>
                    <th className="px-4 py-2.5">{isId ? 'Aksi' : 'Action'}</th>
                    <th className="px-4 py-2.5">Target</th>
                    <th className="px-5 py-2.5 text-right">{isId ? 'Hasil' : 'Outcome'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.05] font-mono">
                  {auditLogs.slice(0, 20).map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-5 py-2.5 text-slate-400 tabular-nums">
                        {formatRelativeTime(entry.timestamp)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{entry.action}</td>
                      <td className="px-4 py-2.5 text-slate-900 dark:text-slate-100">{entry.target}</td>
                      <td className="px-5 py-2.5 text-right text-emerald-600 dark:text-emerald-400">
                        {entry.outcome}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'build' && (
        <div className="space-y-6">
          <section className={`rounded-2xl overflow-hidden ${surface.panel}`}>
            <div className="border-b border-slate-200 dark:border-white/[0.06] px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Delivery Phases Included in Repository
              </h3>
            </div>
            <ul className="divide-y divide-slate-200/80 dark:divide-white/[0.05] text-sm">
              {PHASES.map((p) => (
                <li key={p.phase} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 px-5 py-3.5">
                  <span className="w-20 shrink-0 font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                    {p.phase}
                  </span>
                  <span className="text-slate-700 dark:text-slate-300">{p.scope}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className={`rounded-2xl overflow-hidden ${surface.panel}`}>
            <div className="border-b border-slate-200 dark:border-white/[0.06] px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Windows 10/11 Build &amp; Verification Commands
              </h3>
            </div>
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.05]">
              {BUILD_COMMANDS.map((item) => (
                <div key={item.label} className="px-5 py-3.5 space-y-1.5">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-400">{item.label}</div>
                  <pre className="rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 overflow-x-auto">
                    {item.cmd}
                  </pre>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
