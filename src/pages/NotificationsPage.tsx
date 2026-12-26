import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useBotStation } from '../stores/useBotStationStore';
import { formatRelativeTime, surface } from '../styles/theme';
import type { AlertSeverity } from '../types';

export function NotificationsPage() {
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    alertRules,
    toggleAlertRule,
    updateAlertRuleThreshold,
    notifyToast,
  } = useBotStation();

  const [severityFilter, setSeverityFilter] = useState<'all' | AlertSeverity>('all');

  const filtered = notifications.filter(
    (n) => severityFilter === 'all' || n.severity === severityFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Notifications &amp; Alert Rules
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure Windows toast alerts and optional Telegram bot forwarding for host and process incidents.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => notifyToast('info', 'Test notification dispatched via EstebanZX alert engine.')}
            className={surface.btnSecondary}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>Send Test Alert</span>
          </button>
          <button onClick={markAllNotificationsRead} className={surface.btnPrimary}>
            <CheckCheck className="h-3.5 w-3.5" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Feed */}
        <section className={`lg:col-span-2 rounded-xl overflow-hidden ${surface.panel}`}>
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Events
            </h3>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
              {(['all', 'critical', 'warning', 'info'] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setSeverityFilter(lvl)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                    severityFilter === lvl
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {filtered.length === 0 ? (
              <li className="px-5 py-10 text-center text-sm text-slate-500">
                No notifications match this severity filter.
              </li>
            ) : (
              filtered.map((n) => (
                <li
                  key={n.id}
                  className={`px-5 py-4 transition-colors ${
                    n.read ? 'opacity-70' : 'bg-blue-600/[0.03] dark:bg-blue-500/[0.05]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-medium capitalize ${
                            n.severity === 'critical'
                              ? 'text-red-600 dark:text-red-400'
                              : n.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-blue-600 dark:text-blue-400'
                          }`}
                        >
                          {n.severity}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {formatRelativeTime(n.timestamp)}
                        </span>
                        {!n.read && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="font-medium text-blue-600 dark:text-blue-400">Unread</span>
                          </>
                        )}
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {n.body}
                      </p>
                    </div>
                    {!n.read && (
                      <button
                        onClick={() => markNotificationRead(n.id)}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>

        {/* Alert Rules */}
        <section className={`rounded-xl overflow-hidden ${surface.panel}`}>
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Threshold Rules
            </h3>
          </div>
          <ul className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {alertRules.map((rule) => (
              <li key={rule.id} className="px-5 py-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {rule.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={() => toggleAlertRule(rule.id, 'enabled')}
                    aria-label={`Enable ${rule.label}`}
                  />
                </div>
                {(rule.metric === 'cpu' || rule.metric === 'memory' || rule.metric === 'disk') && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Trigger above</span>
                    <input
                      type="number"
                      min={10}
                      max={99}
                      value={rule.threshold}
                      onChange={(e) => updateAlertRuleThreshold(rule.id, Number(e.target.value))}
                      className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100"
                    />
                    <span>%</span>
                  </div>
                )}
                <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={rule.desktopToast}
                      onChange={() => toggleAlertRule(rule.id, 'desktopToast')}
                    />
                    Desktop Toast
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={rule.telegramForward}
                      onChange={() => toggleAlertRule(rule.id, 'telegramForward')}
                    />
                    Telegram
                  </label>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
