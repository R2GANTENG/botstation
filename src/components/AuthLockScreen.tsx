import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { useBotStation } from '../stores/useBotStationStore';
import { surface } from '../styles/theme';

export function AuthLockScreen() {
  const {
    account,
    unlockAccount,
    removeLocalAccount,
    settings,
    updateSettings,
    t,
  } = useBotStation();

  const [email, setEmail] = useState(account?.email ?? '');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [needsTotp, setNeedsTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  if (!account) return null;

  const isId = settings.language === 'id';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await unlockAccount(email, password, needsTotp ? totpCode : undefined);
      if (res.ok) return;
      if (res.needsTotp) {
        setNeedsTotp(true);
      }
      if (res.error) {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-[#f5f5f2] dark:bg-[#09090b] px-4 py-8 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      <div
        className="pointer-events-none fixed inset-0 r2-grid-bg opacity-45 dark:opacity-30"
        aria-hidden="true"
      />

      {/* Quick ID/EN switch */}
      <div className="fixed right-5 top-5 z-20 inline-flex items-center gap-1 rounded-lg border border-zinc-900/10 dark:border-white/10 bg-white/85 dark:bg-[#111114]/90 backdrop-blur-md p-1">
        {(['id', 'en'] as const).map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => updateSettings({ language: lang })}
            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase transition-colors ${
              settings.language === lang
                ? 'bg-zinc-900 text-white dark:bg-[#bef264] dark:text-[#09090b]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            {lang}
          </button>
        ))}
      </div>

      <div
        className={`relative z-10 w-full max-w-md rounded-xl p-7 shadow-2xl r2-modal-enter ${surface.panel}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-[#bef264] dark:bg-[#bef264] dark:text-[#09090b] text-xs font-extrabold tracking-tight shrink-0">
              EZ
            </span>
            <div>
              <div
                className="text-base font-bold tracking-[-0.02em] text-zinc-950 dark:text-white leading-none"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                EstebanZX
              </div>
              <div className="mt-1 text-[10px] font-medium tracking-wide text-zinc-500 dark:text-zinc-400">
                software by R2 DEVELOPER
              </div>
            </div>
          </div>
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-900/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] text-zinc-600 dark:text-zinc-300">
            {needsTotp ? <ShieldCheck className="h-4 w-4 text-emerald-500 dark:text-[#bef264]" /> : <Lock className="h-4 w-4" />}
          </span>
        </div>

        <h1
          className="mt-6 text-xl font-bold tracking-[-0.02em] text-zinc-950 dark:text-white"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {needsTotp ? t('auth.totpTitle') : t('auth.signInTitle')}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {needsTotp ? t('auth.enter2fa') : t('auth.localDesc')}
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {!needsTotp ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('auth.emailLabel')}
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={surface.input}
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('auth.passwordLabel')}
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${surface.input} pr-10`}
                    autoFocus
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('auth.totpCodeLabel')}
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className={`${surface.input} pl-9 font-mono tracking-widest`}
                  autoFocus
                  required
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setNeedsTotp(false);
                  setTotpCode('');
                  setError(null);
                }}
                className="mt-2 text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                {isId ? '← Kembali ke password' : '← Back to password'}
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`${surface.btnPrimary} w-full py-2.5`}
          >
            <Lock className="h-4 w-4" />
            <span>
              {submitting
                ? isId
                  ? 'Memeriksa...'
                  : 'Verifying...'
                : needsTotp
                ? t('auth.unlock')
                : t('auth.submitSignIn')}
            </span>
          </button>
        </form>

        <div className="mt-6 border-t border-slate-900/[0.07] dark:border-white/[0.06] pt-4">
          {!confirmRemove ? (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-red-500 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {isId ? 'Lupa password / hapus kunci lokal' : 'Forgot password / remove local lock'}
              </span>
            </button>
          ) : (
            <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 space-y-2.5">
              <p className="text-xs text-red-700 dark:text-red-300">
                {isId
                  ? 'Hapus akun lokal & kunci 2FA dari browser ini? Data profil server tetap aman.'
                  : 'Remove the local account and 2FA lock from this browser? Saved server profiles remain intact.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={removeLocalAccount}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                >
                  {t('common.delete')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(false)}
                  className={surface.btnSecondary}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
