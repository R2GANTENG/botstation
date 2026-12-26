import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  INITIAL_ALERT_RULES,
  INITIAL_API_MONITORS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BOTS,
  INITIAL_DEPLOYMENT_RUNS,
  INITIAL_DEPLOYMENTS,
  INITIAL_LOGS,
  INITIAL_METRICS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PROCESSES,
  INITIAL_SERVERS,
  INITIAL_SETTINGS,
  INITIAL_SFTP,
} from '../services/seedData';
import { normalizePosixPath, redactPotentialSecrets, validateMonitorUrl } from '../services/validators';
import { invokeTauri, isTauriRuntime } from '../services/tauriBridge';
import { translate, type I18nKey } from '../services/i18n';
import {
  sshConnect,
  sshDisconnect,
  sshExec,
  sshFetchMetrics,
  sshListPm2,
  sshPm2Action,
  sshPm2Logs,
  sshPm2Start,
  sshSftpChmod,
  sshSftpDelete,
  sshSftpList,
  sshSftpMkdir,
  sshSftpRead,
  sshSftpRename,
  sshSftpUploadBatch,
  sshSftpWrite,
} from '../services/sshApi';
import {
  hashPassword,
  sha256Hex,
  verifyPassword,
  verifyTotpCode,
} from '../services/cryptoAuth';
import type {
  AlertRule,
  ApiMonitor,
  AppNotification,
  AppSettings,
  AuditEntry,
  ConfirmDialogState,
  DeploymentConfig,
  DeploymentRun,
  LocalAccount,
  LogLine,
  Pm2Action,
  Pm2Process,
  RouteId,
  ServerProfile,
  SftpNode,
  TelegramBot,
  TerminalTab,
  ToastMessage,
  VpsSnapshot,
} from '../types';

const STORAGE_KEY = 'estebanzx_workspace_v2';

interface PersistedSlice {
  servers: ServerProfile[];
  bots: TelegramBot[];
  apis: ApiMonitor[];
  deployments: DeploymentConfig[];
  deploymentRuns: DeploymentRun[];
  notifications: AppNotification[];
  alertRules: AlertRule[];
  auditLogs: AuditEntry[];
  settings: AppSettings;
  account: LocalAccount | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function loadPersisted(): Partial<PersistedSlice> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const loadedServers = Array.isArray(parsed.servers)
      ? (parsed.servers as ServerProfile[]).map((s) => ({
          ...s,
          // Real SSH sessions only live in server RAM; on fresh reload state is honestly disconnected.
          connectionState: 'disconnected' as const,
        }))
      : undefined;
    return {
      servers: loadedServers,
      bots: Array.isArray(parsed.bots) ? (parsed.bots as TelegramBot[]) : undefined,
      apis: Array.isArray(parsed.apis) ? (parsed.apis as ApiMonitor[]) : undefined,
      deployments: Array.isArray(parsed.deployments) ? (parsed.deployments as DeploymentConfig[]) : undefined,
      deploymentRuns: Array.isArray(parsed.deploymentRuns) ? (parsed.deploymentRuns as DeploymentRun[]) : undefined,
      notifications: Array.isArray(parsed.notifications) ? (parsed.notifications as AppNotification[]) : undefined,
      alertRules: Array.isArray(parsed.alertRules) ? (parsed.alertRules as AlertRule[]) : undefined,
      auditLogs: Array.isArray(parsed.auditLogs) ? (parsed.auditLogs as AuditEntry[]) : undefined,
      settings: isRecord(parsed.settings)
        ? { ...INITIAL_SETTINGS, ...(parsed.settings as Partial<AppSettings>) }
        : undefined,
      account: isRecord(parsed.account) ? (parsed.account as unknown as LocalAccount) : null,
    };
  } catch {
    return {};
  }
}

interface SecretOverride {
  password?: string;
  privateKey?: string;
  passphrase?: string;
}

interface BotStationContextValue {
  isTauri: boolean;
  route: RouteId;
  setRoute: (route: RouteId) => void;
  activeServerId: string;
  setActiveServerId: (id: string) => void;
  activeServer: ServerProfile | undefined;
  servers: ServerProfile[];
  sessionIds: Record<string, string>;
  lastErrorByServer: Record<string, string>;
  pm2InstalledByServer: Record<string, boolean>;
  sftpLoadingByServer: Record<string, boolean>;
  sftpErrorByServer: Record<string, string>;
  metrics: Record<string, VpsSnapshot[]>;
  processes: Pm2Process[];
  logs: LogLine[];
  logsPaused: boolean;
  setLogsPaused: (paused: boolean) => void;
  terminalTabs: TerminalTab[];
  activeTerminalTabId: string;
  setActiveTerminalTabId: (id: string) => void;
  bots: TelegramBot[];
  apis: ApiMonitor[];
  sftp: Record<string, SftpNode[]>;
  deployments: DeploymentConfig[];
  deploymentRuns: DeploymentRun[];
  notifications: AppNotification[];
  alertRules: AlertRule[];
  auditLogs: AuditEntry[];
  settings: AppSettings;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  confirmDialog: ConfirmDialogState | null;
  requestConfirm: (state: ConfirmDialogState) => void;
  closeConfirm: () => void;
  notifyToast: (kind: ToastMessage['kind'], message: string) => void;
  // Server ops (real SSH)
  saveServer: (
    profile: Omit<ServerProfile, 'id' | 'createdAt' | 'hostFingerprint' | 'connectionState' | 'osInfo'> & {
      id?: string;
      hostFingerprint?: string;
      secretValue?: string;
      privateKey?: string;
      saveSecretInSession?: boolean;
      clearSecret?: boolean;
      connectNow?: boolean;
    }
  ) => Promise<{ id: string; connected: boolean; error?: string }>;
  deleteServer: (id: string) => void;
  clearServerSecret: (id: string) => void;
  connectServer: (id: string, override?: SecretOverride) => Promise<{ ok: boolean; error?: string }>;
  disconnectServer: (id: string) => Promise<void>;
  testServerConnection: (id: string) => Promise<void>;
  refreshServerData: (id: string) => Promise<void>;
  // PM2 ops (real SSH)
  refreshPm2: (serverId: string) => Promise<void>;
  controlProcess: (processId: string, action: Pm2Action) => Promise<void>;
  addProcess: (proc: Pick<Pm2Process, 'serverId' | 'name' | 'namespace' | 'mode' | 'interpreter' | 'scriptPath'>) => Promise<{ ok: boolean; error?: string }>;
  // Logs (real SSH)
  refreshLogs: (serverId?: string, processName?: string) => Promise<void>;
  clearLogs: (serverId?: string) => void;
  // Terminal (real SSH)
  addTerminalTab: (serverId?: string) => void;
  closeTerminalTab: (tabId: string) => void;
  runTerminalCommand: (tabId: string, rawCmd: string) => Promise<void>;
  // Bots
  saveBot: (bot: Omit<TelegramBot, 'id' | 'status' | 'messagesPerMin' | 'avgLatencyMs' | 'lastUpdateAt'> & { id?: string }) => void;
  deleteBot: (id: string) => void;
  toggleBotStatus: (id: string) => void;
  pingBot: (id: string) => void;
  // APIs
  saveApiMonitor: (monitor: Omit<ApiMonitor, 'id' | 'status' | 'lastStatusCode' | 'lastLatencyMs' | 'uptimePercent' | 'historyMs' | 'lastCheckedAt'> & { id?: string }) => string | null;
  deleteApiMonitor: (id: string) => void;
  probeApi: (id: string) => Promise<void>;
  // SFTP (real SSH)
  loadSftpDir: (serverId: string, dirPath: string) => Promise<void>;
  readSftpFile: (serverId: string, filePath: string) => Promise<string>;
  createSftpFolder: (serverId: string, parentPath: string, folderName: string) => Promise<void>;
  saveSftpFile: (serverId: string, filePath: string, content: string, parentPath?: string, name?: string) => Promise<void>;
  uploadSftpBatch: (
    serverId: string,
    targetDir: string,
    items: Array<{ relativePath: string; content: string; sizeBytes: number; isBase64?: boolean }>
  ) => Promise<void>;
  deleteSftpEntry: (serverId: string, path: string, isDir: boolean) => Promise<void>;
  chmodSftpEntry: (serverId: string, path: string, mode: string) => Promise<void>;
  renameSftpEntry: (serverId: string, path: string, newName: string) => Promise<void>;
  // Deployments
  addDeployment: (dep: Omit<DeploymentConfig, 'id' | 'lastReleaseSha' | 'previousReleaseSha' | 'lastDeployedAt' | 'status'>) => void;
  triggerDeployment: (deploymentId: string) => Promise<void>;
  rollbackDeployment: (deploymentId: string) => Promise<void>;
  // Notifications & rules
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  toggleAlertRule: (id: string, field: 'enabled' | 'desktopToast' | 'telegramForward') => void;
  updateAlertRuleThreshold: (id: string, threshold: number) => void;
  // Settings & Local Auth / 2FA
  t: (key: I18nKey) => string;
  account: LocalAccount | null;
  isLocked: boolean;
  createLocalAccount: (displayName: string, email: string, password: string) => Promise<string | null>;
  unlockAccount: (email: string, password: string, totpOrRecovery?: string) => Promise<{ ok: boolean; needsTotp?: boolean; error?: string }>;
  lockApp: () => void;
  removeLocalAccount: () => void;
  enableTotp2fa: (secret: string, recoveryCodes: string[]) => Promise<void>;
  disableTotp2fa: () => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetWorkspace: () => void;
  selectedLogProcess: string | null;
  setSelectedLogProcess: (name: string | null) => void;
}

const BotStationContext = createContext<BotStationContextValue | null>(null);

const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function BotStationProvider({ children }: { children: React.ReactNode }) {
  const initial = loadPersisted();

  const [route, setRoute] = useState<RouteId>('dashboard');
  const [servers, setServers] = useState<ServerProfile[]>(initial?.servers ?? INITIAL_SERVERS);
  const [activeServerId, setActiveServerId] = useState<string>(
    (initial?.servers ?? INITIAL_SERVERS)[0]?.id ?? ''
  );
  const [metrics, setMetrics] = useState<Record<string, VpsSnapshot[]>>(INITIAL_METRICS);
  const [processes, setProcesses] = useState<Pm2Process[]>(INITIAL_PROCESSES);
  const [logs, setLogs] = useState<LogLine[]>(INITIAL_LOGS);
  const [logsPaused, setLogsPaused] = useState(false);
  const [selectedLogProcess, setSelectedLogProcess] = useState<string | null>(null);

  const [terminalTabs, setTerminalTabs] = useState<TerminalTab[]>(() => {
    const first = (initial?.servers ?? INITIAL_SERVERS)[0];
    if (!first) return [];
    return [
      {
        id: 'term-1',
        title: `${first.username}@${first.name}`,
        serverId: first.id,
        cwd: first.homeDir ?? (first.username === 'root' ? '/root' : `/home/${first.username}`),
        entries: [
          {
            id: 'te-init-1',
            type: 'system',
            text: `Belum terhubung ke ${first.username}@${first.host}:${first.port}. Hubungkan di menu Server untuk membuka sesi SSH nyata.`,
            timestamp: new Date().toISOString(),
          },
        ],
        history: [],
      },
    ];
  });
  const [activeTerminalTabId, setActiveTerminalTabId] = useState('term-1');

  const [bots, setBots] = useState<TelegramBot[]>(initial?.bots ?? INITIAL_BOTS);
  const [apis, setApis] = useState<ApiMonitor[]>(initial?.apis ?? INITIAL_API_MONITORS);
  const [sftp, setSftp] = useState<Record<string, SftpNode[]>>(INITIAL_SFTP);
  const [deployments, setDeployments] = useState<DeploymentConfig[]>(initial?.deployments ?? INITIAL_DEPLOYMENTS);
  const [deploymentRuns, setDeploymentRuns] = useState<DeploymentRun[]>(initial?.deploymentRuns ?? INITIAL_DEPLOYMENT_RUNS);
  const [notifications, setNotifications] = useState<AppNotification[]>(initial?.notifications ?? INITIAL_NOTIFICATIONS);
  const [alertRules, setAlertRules] = useState<AlertRule[]>(initial?.alertRules ?? INITIAL_ALERT_RULES);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>(initial?.auditLogs ?? INITIAL_AUDIT_LOGS);
  const [settings, setSettings] = useState<AppSettings>(initial?.settings ?? INITIAL_SETTINGS);
  const [account, setAccount] = useState<LocalAccount | null>(initial?.account ?? null);
  const [isLocked, setIsLocked] = useState<boolean>(
    Boolean(initial?.account && initial?.settings?.appLockEnabled)
  );

  // Strictly in-memory session state — NEVER written to localStorage or disk.
  const [sessionIds, setSessionIds] = useState<Record<string, string>>({});
  const [sessionSecrets, setSessionSecrets] = useState<Record<string, SecretOverride>>({});
  const [lastErrorByServer, setLastErrorByServer] = useState<Record<string, string>>({});
  const [pm2InstalledByServer, setPm2InstalledByServer] = useState<Record<string, boolean>>({});
  const [sftpLoadingByServer, setSftpLoadingByServer] = useState<Record<string, boolean>>({});
  const [sftpErrorByServer, setSftpErrorByServer] = useState<Record<string, string>>({});

  const sessionIdsRef = useRef<Record<string, string>>({});
  sessionIdsRef.current = sessionIds;
  const metricsErrorByServerRef = useRef<Record<string, string>>({});

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const t = useCallback(
    (key: I18nKey) => translate(settings.language ?? 'id', key),
    [settings.language]
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Persist workspace metadata to localStorage (ZERO passwords, ZERO private keys, ZERO live session tokens)
  useEffect(() => {
    try {
      const payload: PersistedSlice = {
        servers: servers.map((s) => ({ ...s, connectionState: 'disconnected' })),
        bots,
        apis,
        deployments,
        deploymentRuns,
        notifications,
        alertRules,
        auditLogs,
        settings,
        account,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [servers, bots, apis, deployments, deploymentRuns, notifications, alertRules, auditLogs, settings, account]);

  const notifyToast = useCallback((kind: ToastMessage['kind'], message: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const appendAudit = useCallback((action: string, target: string, outcome: AuditEntry['outcome'], serverId?: string) => {
    setAuditLogs((prev) => [
      { id: makeId('au'), timestamp: new Date().toISOString(), serverId, action, target, outcome },
      ...prev.slice(0, 149),
    ]);
  }, []);

  const appendLog = useCallback(
    (serverId: string, processName: string, level: LogLine['level'], message: string) => {
      const clean = settings.redactSensitiveLogs ? redactPotentialSecrets(message) : message;
      setLogs((prev) => [
        ...prev.slice(-299),
        { id: makeId('lg'), timestamp: new Date().toISOString(), serverId, processName, level, message: clean },
      ]);
    },
    [settings.redactSensitiveLogs]
  );

  const handleSessionLost = useCallback((serverId: string, errorMsg: string) => {
    setSessionIds((prev) => {
      const next = { ...prev };
      delete next[serverId];
      return next;
    });
    setServers((prev) =>
      prev.map((s) => (s.id === serverId ? { ...s, connectionState: 'disconnected' } : s))
    );
    setLastErrorByServer((prev) => ({ ...prev, [serverId]: errorMsg }));
  }, []);

  const fetchMetricsForSession = useCallback(
    async (serverId: string, sid: string) => {
      try {
        const res = await sshFetchMetrics(sid);
        delete metricsErrorByServerRef.current[serverId];
        setMetrics((prev) => ({
          ...prev,
          [serverId]: [...(prev[serverId] ?? []).slice(-29), res.snapshot],
        }));
        setServers((prev) =>
          prev.map((s) =>
            s.id === serverId
              ? { ...s, osInfo: res.osInfo, cpuCores: res.cpuCores, connectionState: 'connected' }
              : s
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Sesi SSH sudah berakhir') || msg.includes('Belum terhubung')) {
          handleSessionLost(serverId, msg);
        } else if (metricsErrorByServerRef.current[serverId] !== msg) {
          metricsErrorByServerRef.current[serverId] = msg;
          notifyToast('error', msg);
        }
      }
    },
    [handleSessionLost, notifyToast]
  );

  const refreshPm2WithSession = useCallback(
    async (serverId: string, sid: string) => {
      const res = await sshListPm2(sid, serverId);
      setPm2InstalledByServer((prev) => ({ ...prev, [serverId]: res.installed }));
      setProcesses((prev) => [
        ...prev.filter((p) => p.serverId !== serverId),
        ...res.processes,
      ]);
    },
    []
  );

  const refreshPm2 = useCallback(
    async (serverId: string) => {
      const sid = sessionIdsRef.current[serverId];
      if (!sid) {
        notifyToast('warning', settings.language === 'id' ? 'Hubungkan server SSH terlebih dahulu.' : 'Connect the SSH server first.');
        return;
      }
      try {
        await refreshPm2WithSession(serverId, sid);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Sesi SSH sudah berakhir')) handleSessionLost(serverId, msg);
        notifyToast('error', msg);
      }
    },
    [refreshPm2WithSession, handleSessionLost, notifyToast, settings.language]
  );

  const refreshLogs = useCallback(
    async (serverId?: string, processName?: string) => {
      const targetId = serverId ?? activeServerId;
      if (!targetId) return;
      const sid = sessionIdsRef.current[targetId];
      if (!sid) return;
      try {
        const res = await sshPm2Logs(sid, targetId, processName, 80);
        setPm2InstalledByServer((prev) => ({ ...prev, [targetId]: res.installed }));
        const cleanLogs = settings.redactSensitiveLogs
          ? res.logs.map((l) => ({ ...l, message: redactPotentialSecrets(l.message) }))
          : res.logs;
        setLogs((prev) => [
          ...prev.filter((l) => l.serverId !== targetId),
          ...cleanLogs,
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Sesi SSH sudah berakhir')) handleSessionLost(targetId, msg);
        notifyToast('error', msg);
      }
    },
    [activeServerId, settings.redactSensitiveLogs, handleSessionLost, notifyToast]
  );

  const loadSftpDirWithSession = useCallback(
    async (serverId: string, sid: string, dirPath: string) => {
      setSftpLoadingByServer((prev) => ({ ...prev, [serverId]: true }));
      setSftpErrorByServer((prev) => {
        const next = { ...prev };
        delete next[serverId];
        return next;
      });
      try {
        const res = await sshSftpList(sid, dirPath);
        setSftp((prev) => {
          const existing = prev[serverId] ?? [];
          const safeEntries = Array.isArray(res?.entries) ? res.entries : [];
          const resPath = typeof res?.path === 'string' ? res.path : dirPath;
          const kept = existing.filter((n) => normalizePosixPath(n.parentPath) !== normalizePosixPath(resPath));
          return {
            ...prev,
            [serverId]: [...kept, ...safeEntries],
          };
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Sesi SSH sudah berakhir')) handleSessionLost(serverId, msg);
        setSftpErrorByServer((prev) => ({ ...prev, [serverId]: msg }));
      } finally {
        setSftpLoadingByServer((prev) => ({ ...prev, [serverId]: false }));
      }
    },
    [handleSessionLost]
  );

  const loadSftpDir = useCallback(
    async (serverId: string, dirPath: string) => {
      const sid = sessionIdsRef.current[serverId];
      if (!sid) {
        setSftpErrorByServer((prev) => ({
          ...prev,
          [serverId]: settings.language === 'id' ? 'Belum terhubung ke SSH.' : 'Not connected to SSH.',
        }));
        return;
      }
      await loadSftpDirWithSession(serverId, sid, dirPath);
    },
    [loadSftpDirWithSession, settings.language]
  );

  // Real polling loop — ONLY polls servers with an active real ssh2 session.
  useEffect(() => {
    const activeEntries = Object.entries(sessionIds);
    if (activeEntries.length === 0) return;

    const intervalMs = Math.max(3, settings.pollIntervalSecs) * 1000;
    const timer = window.setInterval(() => {
      for (const [serverId, sid] of Object.entries(sessionIdsRef.current)) {
        void fetchMetricsForSession(serverId, sid);
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [sessionIds, settings.pollIntervalSecs, fetchMetricsForSession]);

  const activeServer = servers.find((s) => s.id === activeServerId) ?? servers[0];

  const connectServerInternal = useCallback(
    async (
      target: ServerProfile,
      override?: SecretOverride,
      saveSecret = false
    ): Promise<{ ok: boolean; error?: string }> => {
      const secret = override ?? sessionSecrets[target.id];
      const canUseNativeSavedSecret = isTauriRuntime() && target.hasSavedSecret;
      const canUseNativeKeyPath = isTauriRuntime() && Boolean(target.keyPath);
      if (target.authMethod === 'password' && !secret?.password && !canUseNativeSavedSecret) {
        const msg =
          settings.language === 'id'
            ? 'Masukkan password VPS untuk menghubungkan ke SSH.'
            : 'Enter the VPS password to connect over SSH.';
        setLastErrorByServer((prev) => ({ ...prev, [target.id]: msg }));
        return { ok: false, error: msg };
      }
      if (
        target.authMethod === 'key' &&
        !secret?.privateKey &&
        !canUseNativeKeyPath
      ) {
        const msg =
          settings.language === 'id'
            ? 'Tempel SSH Private Key untuk menghubungkan dari browser.'
            : 'Paste an SSH Private Key to connect from the browser.';
        setLastErrorByServer((prev) => ({ ...prev, [target.id]: msg }));
        return { ok: false, error: msg };
      }

      setLastErrorByServer((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });

      try {
        const res = await sshConnect({
          server: target,
          saveSecret,
          host: target.host,
          port: target.port,
          username: target.username,
          authMethod: target.authMethod,
          password: secret?.password,
          privateKey: secret?.privateKey,
          passphrase: secret?.passphrase,
        });

        // Close any previous live session for this server
        const oldSid = sessionIdsRef.current[target.id];
        if (oldSid) {
          void sshDisconnect(oldSid).catch(() => {});
        }

        setSessionIds((prev) => ({ ...prev, [target.id]: res.sessionId }));
        setServers((prev) =>
          prev.map((s) =>
            s.id === target.id
              ? {
                  ...s,
                  connectionState: 'connected',
                  hostFingerprint: res.hostFingerprint,
                  osInfo: res.osInfo,
                  cpuCores: res.cpuCores,
                  homeDir: res.homeDir,
                  lastConnectedAt: new Date().toISOString(),
                }
              : s
          )
        );

        // Update terminal tab if one exists for this server
        setTerminalTabs((prev) => {
          const exists = prev.some((tab) => tab.serverId === target.id);
          if (!exists) {
            const newId = makeId('term');
            setActiveTerminalTabId(newId);
            return [
              ...prev,
              {
                id: newId,
                title: `${res.username}@${target.name}`,
                serverId: target.id,
                cwd: res.homeDir,
                entries: [
                  {
                    id: makeId('te'),
                    type: 'system',
                    text: `Terhubung ke ${res.username}@${res.host}:${res.port} (${res.osInfo})`,
                    timestamp: new Date().toISOString(),
                  },
                ],
                history: [],
              },
            ];
          }
          return prev.map((tab) =>
            tab.serverId === target.id
              ? {
                  ...tab,
                  cwd: res.homeDir,
                  entries: [
                    ...(Array.isArray(tab.entries) ? tab.entries : []),
                    {
                      id: makeId('te'),
                      type: 'system',
                      text: `Sesi SSH aktif ke ${res.username}@${res.host}:${res.port} (${res.hostFingerprint})`,
                      timestamp: new Date().toISOString(),
                    },
                  ],
                }
              : tab
          );
        });

        appendAudit('ssh.connect', target.name, 'ok', target.id);
        notifyToast(
          'success',
          settings.language === 'id'
            ? `Terhubung ke ${target.name} (${res.osInfo}).`
            : `Connected to ${target.name} (${res.osInfo}).`
        );

        // Fetch real data right away
        void Promise.allSettled([
          fetchMetricsForSession(target.id, res.sessionId),
          refreshPm2WithSession(target.id, res.sessionId),
          loadSftpDirWithSession(target.id, res.sessionId, res.homeDir),
        ]).then((results) => {
          const pm2Result = results[1];
          if (pm2Result.status === 'rejected') {
            const msg = pm2Result.reason instanceof Error ? pm2Result.reason.message : String(pm2Result.reason);
            notifyToast('error', msg);
          }
        });

        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setServers((prev) =>
          prev.map((s) => (s.id === target.id ? { ...s, connectionState: 'unreachable' } : s))
        );
        setLastErrorByServer((prev) => ({ ...prev, [target.id]: msg }));
        appendAudit('ssh.connect', target.name, 'failed', target.id);
        notifyToast('error', msg);
        return { ok: false, error: msg };
      }
    },
    [
      sessionSecrets,
      settings.language,
      appendAudit,
      notifyToast,
      fetchMetricsForSession,
      refreshPm2WithSession,
      loadSftpDirWithSession,
    ]
  );

  const connectServer = useCallback(
    async (id: string, override?: SecretOverride) => {
      const target = servers.find((s) => s.id === id);
      if (!target) return { ok: false, error: 'Server tidak ditemukan.' };
      if (override && (override.password || override.privateKey)) {
        setSessionSecrets((prev) => ({ ...prev, [id]: override }));
        setServers((prev) => prev.map((s) => (s.id === id ? { ...s, hasSavedSecret: true } : s)));
      }
      return connectServerInternal(target, override);
    },
    [servers, connectServerInternal]
  );

  const disconnectServer = useCallback(
    async (id: string) => {
      const sid = sessionIdsRef.current[id];
      if (sid) {
        await sshDisconnect(sid).catch(() => {});
      }
      setSessionIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setServers((prev) =>
        prev.map((s) => (s.id === id ? { ...s, connectionState: 'disconnected' } : s))
      );
      appendAudit('ssh.disconnect', id, 'ok', id);
      notifyToast('info', settings.language === 'id' ? 'Koneksi SSH diputus.' : 'SSH disconnected.');
    },
    [appendAudit, notifyToast, settings.language]
  );

  const saveServer: BotStationContextValue['saveServer'] = async (input) => {
    const isEdit = Boolean(input.id);
    const id = input.id ?? makeId('srv');
    const existing = servers.find((s) => s.id === id);

    let hasSavedSecret = existing?.hasSavedSecret ?? false;
    let effectiveOverride: SecretOverride | undefined = sessionSecrets[id];

    if (input.clearSecret) {
      hasSavedSecret = false;
      effectiveOverride = undefined;
      setSessionSecrets((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } else if (input.secretValue || input.privateKey) {
      const nextSecret: SecretOverride = {
        password: input.authMethod === 'password' ? input.secretValue : undefined,
        privateKey: input.authMethod === 'key' ? input.privateKey : undefined,
        passphrase: input.authMethod === 'key' ? input.secretValue : undefined,
      };
      effectiveOverride = nextSecret;
      if (input.saveSecretInSession !== false) {
        hasSavedSecret = true;
        setSessionSecrets((prev) => ({ ...prev, [id]: nextSecret }));
      }
    }

    const record: ServerProfile = {
      id,
      name: input.name.trim(),
      host: input.host.trim(),
      port: input.port,
      username: input.username.trim(),
      authMethod: input.authMethod,
      keyPath: input.keyPath?.trim() || undefined,
      hasSavedSecret,
      region: input.region.trim() || 'VPS',
      tags: input.tags,
      hostFingerprint: input.hostFingerprint || existing?.hostFingerprint || 'Belum diverifikasi',
      connectionState: existing?.connectionState ?? 'disconnected',
      osInfo: existing?.osInfo ?? 'Belum terhubung',
      cpuCores: input.cpuCores || existing?.cpuCores || 1,
      homeDir: existing?.homeDir,
      lastConnectedAt: existing?.lastConnectedAt,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };

    setServers((prev) => (isEdit ? prev.map((s) => (s.id === id ? record : s)) : [...prev, record]));
    if (!isEdit) {
      setActiveServerId(id);
    }
    appendAudit(isEdit ? 'server.update' : 'server.create', record.name, 'ok', id);

    if (input.connectNow !== false && (effectiveOverride?.password || effectiveOverride?.privateKey || record.authMethod === 'agent')) {
      const result = await connectServerInternal(record, effectiveOverride, input.saveSecretInSession !== false);
      return { id, connected: result.ok, error: result.error };
    }

    notifyToast(
      'success',
      settings.language === 'id'
        ? `Profil server "${record.name}" tersimpan.`
        : `Saved server profile "${record.name}".`
    );
    return { id, connected: false };
  };

  const clearServerSecret = (id: string) => {
    if (isTauriRuntime()) {
      void invokeTauri<void>('clear_server_secret', { serverId: id }).catch((err) => {
        notifyToast('error', err instanceof Error ? err.message : String(err));
      });
    }
    setSessionSecrets((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setServers((prev) => prev.map((s) => (s.id === id ? { ...s, hasSavedSecret: false } : s)));
    appendAudit('server.secret_cleared', id, 'ok', id);
    notifyToast(
      'info',
      settings.language === 'id' ? 'Password sesi dihapus.' : 'Session password cleared.'
    );
  };

  const deleteServer = (id: string) => {
    const target = servers.find((s) => s.id === id);
    const sid = sessionIdsRef.current[id];
    if (sid) void sshDisconnect(sid).catch(() => {});
    if (isTauriRuntime()) {
      void invokeTauri<void>('delete_server', { serverId: id, confirmed: true }).catch((err) => {
        notifyToast('error', err instanceof Error ? err.message : String(err));
      });
    }

    setSessionIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSessionSecrets((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setLastErrorByServer((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setServers((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeServerId === id) {
        setActiveServerId(next[0]?.id ?? '');
      }
      return next;
    });
    setMetrics((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setSftp((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setProcesses((prev) => prev.filter((p) => p.serverId !== id));
    setLogs((prev) => prev.filter((l) => l.serverId !== id));
    setTerminalTabs((prev) => prev.filter((tab) => tab.serverId !== id));
    setBots((prev) => prev.filter((b) => b.serverId !== id));
    setDeployments((prev) => prev.filter((d) => d.serverId !== id));
    appendAudit('server.delete', target?.name ?? id, 'ok');
    notifyToast('info', settings.language === 'id' ? `Server "${target?.name ?? id}" dihapus.` : `Deleted server "${target?.name ?? id}".`);
  };

  const testServerConnection = async (id: string) => {
    const target = servers.find((s) => s.id === id);
    if (!target) return;
    await connectServerInternal(target);
  };

  const refreshServerData = async (id: string) => {
    const sid = sessionIdsRef.current[id];
    if (!sid) {
      notifyToast('warning', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    await Promise.allSettled([
      fetchMetricsForSession(id, sid),
      refreshPm2WithSession(id, sid),
      refreshLogs(id),
    ]);
  };

  const controlProcess = async (processId: string, action: Pm2Action) => {
    const proc = processes.find((p) => p.id === processId);
    if (!proc) return;
    const sid = sessionIdsRef.current[proc.serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Server SSH belum terhubung.' : 'SSH server is not connected.');
      return;
    }
    try {
      await sshPm2Action(sid, action, proc.name);
      appendAudit(`pm2.${action}`, proc.name, 'ok', proc.serverId);
      appendLog(proc.serverId, proc.name, action === 'delete' ? 'warn' : 'info', `PM2 ${action} executed on ${proc.name}`);
      notifyToast('success', `PM2 ${action}: ${proc.name}`);
      await refreshPm2WithSession(proc.serverId, sid);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendAudit(`pm2.${action}`, proc.name, 'failed', proc.serverId);
      notifyToast('error', msg);
    }
  };

  const addProcess: BotStationContextValue['addProcess'] = async (input) => {
    const sid = sessionIdsRef.current[input.serverId];
    if (!sid) {
      const msg = settings.language === 'id' ? 'Hubungkan server SSH terlebih dahulu.' : 'Connect SSH server first.';
      notifyToast('error', msg);
      return { ok: false, error: msg };
    }
    try {
      await sshPm2Start(sid, {
        name: input.name.trim(),
        namespace: input.namespace.trim() || 'default',
        mode: input.mode,
        interpreter: input.interpreter,
        scriptPath: input.scriptPath.trim(),
      });
      appendAudit('pm2.start', input.name.trim(), 'ok', input.serverId);
      notifyToast('success', `Started PM2 process "${input.name.trim()}".`);
      await refreshPm2WithSession(input.serverId, sid);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendAudit('pm2.start', input.name.trim(), 'failed', input.serverId);
      notifyToast('error', msg);
      return { ok: false, error: msg };
    }
  };

  const clearLogs = (serverId?: string) => {
    setLogs((prev) => (serverId ? prev.filter((l) => l.serverId !== serverId) : []));
    notifyToast('info', settings.language === 'id' ? 'Buffer log dibersihkan.' : 'Log buffer cleared.');
  };

  const addTerminalTab = (serverId?: string) => {
    const srv = servers.find((s) => s.id === (serverId ?? activeServerId)) ?? activeServer;
    if (!srv) return;
    const id = makeId('term');
    const isOnline = Boolean(sessionIdsRef.current[srv.id]);
    const cwd = srv.homeDir ?? (srv.username === 'root' ? '/root' : `/home/${srv.username}`);
    setTerminalTabs((prev) => [
      ...prev,
      {
        id,
        title: `${srv.username}@${srv.name}`,
        serverId: srv.id,
        cwd,
        entries: [
          {
            id: makeId('te'),
            type: 'system',
            text: isOnline
              ? `Sesi SSH aktif ke ${srv.username}@${srv.host}:${srv.port} (${srv.hostFingerprint})`
              : `Belum terhubung ke ${srv.username}@${srv.host}:${srv.port}. Hubungkan server di menu Server terlebih dahulu.`,
            timestamp: new Date().toISOString(),
          },
        ],
        history: [],
      },
    ]);
    setActiveTerminalTabId(id);
  };

  const closeTerminalTab = (tabId: string) => {
    setTerminalTabs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((tab) => tab.id !== tabId);
      if (activeTerminalTabId === tabId) setActiveTerminalTabId(next[0].id);
      return next;
    });
  };

  const runTerminalCommand = async (tabId: string, rawCmd: string) => {
    const cmd = rawCmd.trim();
    const tab = terminalTabs.find((item) => item.id === tabId);
    if (!tab) return;
    const ts = new Date().toISOString();

    if (cmd === 'clear') {
      setTerminalTabs((prev) =>
        prev.map((item) => (item.id === tabId ? { ...item, entries: [], history: [...item.history, cmd] } : item))
      );
      return;
    }

    if (!cmd) return;

    const sid = sessionIdsRef.current[tab.serverId];
    if (!sid) {
      setTerminalTabs((prev) =>
        prev.map((item) =>
          item.id === tabId
            ? {
                ...item,
                entries: [
                  ...(Array.isArray(item.entries) ? item.entries : []),
                  { id: makeId('te'), type: 'command' as const, text: `${item.cwd} $ ${cmd}`, timestamp: ts },
                  {
                    id: makeId('te'),
                    type: 'stderr' as const,
                    text:
                      settings.language === 'id'
                        ? 'Tidak ada sesi SSH aktif. Buka menu Server lalu klik Connect / Tes terlebih dahulu.'
                        : 'No active SSH session. Open Servers and connect first.',
                    timestamp: ts,
                  },
                ].slice(-250),
                history: [...item.history.slice(-99), cmd],
              }
            : item
        )
      );
      return;
    }

    // Echo command immediately
    setTerminalTabs((prev) =>
      prev.map((item) =>
        item.id === tabId
          ? {
              ...item,
              entries: [
                ...(Array.isArray(item.entries) ? item.entries : []),
                { id: makeId('te'), type: 'command' as const, text: `${item.cwd} $ ${cmd}`, timestamp: ts },
              ].slice(-250),
              history: [...item.history.slice(-99), cmd],
            }
          : item
      )
    );

    try {
      const res = await sshExec(sid, cmd, tab.cwd);
      const outEntries: TerminalTab['entries'] = [];
      if (res.stdout) {
        outEntries.push({ id: makeId('te'), type: 'stdout', text: res.stdout, timestamp: new Date().toISOString() });
      }
      if (res.stderr) {
        outEntries.push({ id: makeId('te'), type: 'stderr', text: res.stderr, timestamp: new Date().toISOString() });
      }
      if (!res.stdout && !res.stderr && res.exitCode !== 0) {
        outEntries.push({
          id: makeId('te'),
          type: 'stderr',
          text: `(exit code ${res.exitCode})`,
          timestamp: new Date().toISOString(),
        });
      }
      setTerminalTabs((prev) =>
        prev.map((item) =>
          item.id === tabId
            ? {
                ...item,
                cwd: res.cwd || item.cwd,
                entries: [...(Array.isArray(item.entries) ? item.entries : []), ...outEntries].slice(-250),
              }
            : item
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Sesi SSH sudah berakhir')) handleSessionLost(tab.serverId, msg);
      setTerminalTabs((prev) =>
        prev.map((item) =>
          item.id === tabId
            ? {
                ...item,
                entries: [
                  ...(Array.isArray(item.entries) ? item.entries : []),
                  { id: makeId('te'), type: 'stderr' as const, text: msg, timestamp: new Date().toISOString() },
                ].slice(-250),
              }
            : item
        )
      );
    }
  };

  const saveBot: BotStationContextValue['saveBot'] = (input) => {
    const isEdit = Boolean(input.id);
    const id = input.id ?? makeId('bot');
    const existing = bots.find((b) => b.id === id);
    const record: TelegramBot = {
      id,
      name: input.name.trim(),
      handle: input.handle.trim().startsWith('@') ? input.handle.trim() : `@${input.handle.trim()}`,
      serverId: input.serverId,
      pm2Process: input.pm2Process.trim(),
      mode: input.mode,
      webhookUrl: input.webhookUrl?.trim() || undefined,
      tokenStoredInVault: input.tokenStoredInVault,
      alertsEnabled: input.alertsEnabled,
      status: existing?.status ?? 'stopped',
      messagesPerMin: existing?.messagesPerMin ?? 0,
      avgLatencyMs: existing?.avgLatencyMs ?? 0,
      lastUpdateAt: new Date().toISOString(),
    };
    setBots((prev) => (isEdit ? prev.map((b) => (b.id === id ? record : b)) : [...prev, record]));
    appendAudit(isEdit ? 'bot.update' : 'bot.create', record.handle, 'ok', record.serverId);
    notifyToast('success', `${isEdit ? 'Updated' : 'Registered'} bot ${record.handle}.`);
  };

  const deleteBot = (id: string) => {
    const target = bots.find((b) => b.id === id);
    setBots((prev) => prev.filter((b) => b.id !== id));
    appendAudit('bot.delete', target?.handle ?? id, 'ok', target?.serverId);
    notifyToast('info', `Removed bot ${target?.handle ?? id}.`);
  };

  const toggleBotStatus = (id: string) => {
    const bot = bots.find((b) => b.id === id);
    if (!bot) return;
    const proc = processes.find((p) => p.serverId === bot.serverId && p.name === bot.pm2Process);
    if (!proc) {
      notifyToast('warning', `Proses PM2 "${bot.pm2Process}" belum ditemukan di server ini.`);
      return;
    }
    void controlProcess(proc.id, proc.status === 'online' ? 'stop' : 'start');
  };

  const pingBot = (id: string) => {
    const bot = bots.find((b) => b.id === id);
    if (!bot) return;
    notifyToast('info', `Gunakan halaman PM2 atau API Monitor untuk memeriksa status live ${bot.handle}.`);
  };

  const saveApiMonitor: BotStationContextValue['saveApiMonitor'] = (input) => {
    const err = validateMonitorUrl(input.url, settings.allowPrivateApiProbes);
    if (err) return err;
    const isEdit = Boolean(input.id);
    const id = input.id ?? makeId('api');
    const existing = apis.find((a) => a.id === id);
    const record: ApiMonitor = {
      id,
      name: input.name.trim(),
      url: input.url.trim(),
      method: input.method,
      expectedStatus: input.expectedStatus,
      intervalSecs: input.intervalSecs,
      serverId: input.serverId,
      status: existing?.status ?? 'degraded',
      lastStatusCode: existing?.lastStatusCode ?? null,
      lastLatencyMs: existing?.lastLatencyMs ?? 0,
      uptimePercent: existing?.uptimePercent ?? 0,
      historyMs: existing?.historyMs ?? [],
      lastCheckedAt: new Date().toISOString(),
    };
    setApis((prev) => (isEdit ? prev.map((a) => (a.id === id ? record : a)) : [...prev, record]));
    notifyToast('success', `${isEdit ? 'Updated' : 'Added'} monitor "${record.name}".`);
    return null;
  };

  const deleteApiMonitor = (id: string) => {
    setApis((prev) => prev.filter((a) => a.id !== id));
    notifyToast('info', 'Removed API monitor.');
  };

  const probeApi = async (id: string) => {
    const target = apis.find((a) => a.id === id);
    if (!target) return;
    const err = validateMonitorUrl(target.url, settings.allowPrivateApiProbes);
    if (err) {
      notifyToast('error', err);
      return;
    }
    const start = performance.now();
    try {
      const res = await fetch(target.url, { method: target.method, mode: 'cors' });
      const latency = Math.round(performance.now() - start);
      const up = res.status === target.expectedStatus;
      setApis((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                status: up ? 'up' : 'down',
                lastStatusCode: res.status,
                lastLatencyMs: latency,
                uptimePercent: up ? 100 : 0,
                historyMs: [...a.historyMs.slice(-11), latency],
                lastCheckedAt: new Date().toISOString(),
              }
            : a
        )
      );
      notifyToast(up ? 'success' : 'warning', `${target.name}: HTTP ${res.status} (${latency}ms)`);
    } catch (fetchErr) {
      const latency = Math.round(performance.now() - start);
      setApis((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                status: 'down',
                lastStatusCode: null,
                lastLatencyMs: latency,
                historyMs: [...a.historyMs.slice(-11), 0],
                lastCheckedAt: new Date().toISOString(),
              }
            : a
        )
      );
      notifyToast('error', `${target.name}: ${fetchErr instanceof Error ? fetchErr.message : 'Request blocked/failed'}`);
    }
  };

  const readSftpFile = async (serverId: string, filePath: string): Promise<string> => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) throw new Error(settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
    const res = await sshSftpRead(sid, filePath);
    return res.content;
  };

  const createSftpFolder = async (serverId: string, parentPath: string, folderName: string) => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    const cleanName = folderName.trim().replace(/[/\\]/g, '');
    if (!cleanName) return;
    const normParent = normalizePosixPath(parentPath || '/');
    const fullPath = normalizePosixPath(`${normParent}/${cleanName}`);
    try {
      await sshSftpMkdir(sid, fullPath);
      appendAudit('sftp.mkdir', fullPath, 'ok', serverId);
      notifyToast('success', settings.language === 'id' ? `Folder "${cleanName}" dibuat.` : `Created folder "${cleanName}".`);
      await loadSftpDirWithSession(serverId, sid, normParent);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const saveSftpFile = async (serverId: string, filePath: string, content: string, parentPath?: string) => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    const normalized = normalizePosixPath(filePath);
    try {
      await sshSftpWrite(sid, normalized, content, false);
      appendAudit('sftp.write', normalized, 'ok', serverId);
      notifyToast('success', settings.language === 'id' ? `${normalized.split('/').pop()} tersimpan ke VPS.` : `Saved ${normalized.split('/').pop()}.`);
      const dir = normalizePosixPath(parentPath ?? (normalized.split('/').slice(0, -1).join('/') || '/'));
      await loadSftpDirWithSession(serverId, sid, dir);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const uploadSftpBatch: BotStationContextValue['uploadSftpBatch'] = async (serverId, targetDir, items) => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    if (items.length === 0) return;
    const base = normalizePosixPath(targetDir || '/');
    try {
      const res = await sshSftpUploadBatch(
        sid,
        base,
        items.map((item) => ({
          relativePath: item.relativePath,
          content: item.content,
          isBase64: item.isBase64,
        }))
      );
      appendAudit('sftp.upload_batch', `${base} (${res.uploaded} file)`, 'ok', serverId);
      notifyToast(
        'success',
        settings.language === 'id'
          ? `Berhasil upload ${res.uploaded} file ke ${base} di VPS.`
          : `Uploaded ${res.uploaded} file(s) to ${base}.`
      );
      await loadSftpDirWithSession(serverId, sid, base);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const deleteSftpEntry = async (serverId: string, path: string, isDir: boolean) => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    const parent = normalizePosixPath(path.split('/').slice(0, -1).join('/') || '/');
    try {
      await sshSftpDelete(sid, path, isDir);
      appendAudit('sftp.delete', path, 'ok', serverId);
      notifyToast('info', settings.language === 'id' ? `${path.split('/').pop()} dihapus.` : `Deleted ${path.split('/').pop()}.`);
      await loadSftpDirWithSession(serverId, sid, parent);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const chmodSftpEntry = async (serverId: string, path: string, mode: string) => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    const parent = normalizePosixPath(path.split('/').slice(0, -1).join('/') || '/');
    try {
      await sshSftpChmod(sid, path, mode);
      appendAudit('sftp.chmod', `${mode} ${path}`, 'ok', serverId);
      notifyToast('success', `Chmod ${mode} diterapkan.`);
      await loadSftpDirWithSession(serverId, sid, parent);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const renameSftpEntry = async (serverId: string, path: string, newName: string) => {
    const sid = sessionIdsRef.current[serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Belum terhubung ke sesi SSH.' : 'Not connected to SSH.');
      return;
    }
    const clean = newName.trim().replace(/[/\\]/g, '');
    if (!clean) return;
    const parent = normalizePosixPath(path.split('/').slice(0, -1).join('/') || '/');
    const newPath = normalizePosixPath(`${parent}/${clean}`);
    try {
      await sshSftpRename(sid, path, newPath);
      appendAudit('sftp.rename', `${path} -> ${newPath}`, 'ok', serverId);
      notifyToast('success', `Renamed to "${clean}".`);
      await loadSftpDirWithSession(serverId, sid, parent);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const addDeployment: BotStationContextValue['addDeployment'] = (input) => {
    const record: DeploymentConfig = {
      ...input,
      id: makeId('dep'),
      lastReleaseSha: 'pending',
      previousReleaseSha: 'none',
      lastDeployedAt: new Date().toISOString(),
      status: 'ready',
    };
    setDeployments((prev) => [...prev, record]);
    notifyToast('success', `Added deployment target "${record.appName}".`);
  };

  const triggerDeployment = async (deploymentId: string) => {
    const dep = deployments.find((d) => d.id === deploymentId);
    if (!dep) return;
    const sid = sessionIdsRef.current[dep.serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Hubungkan server SSH terlebih dahulu untuk deploy.' : 'Connect SSH server first to deploy.');
      return;
    }
    const runId = makeId('run');
    const startedAt = new Date().toISOString();
    const startMs = Date.now();

    setDeployments((prev) => prev.map((d) => (d.id === deploymentId ? { ...d, status: 'running' } : d)));
    setDeploymentRuns((prev) => [
      {
        id: runId,
        deploymentId,
        appName: dep.appName,
        serverId: dep.serverId,
        branch: dep.branch,
        commitSha: 'running',
        status: 'running',
        startedAt,
        durationSecs: 0,
        log: [`Running deployment in ${dep.appDir}...`],
      },
      ...prev,
    ]);

    try {
      const deployCmd = `cd ${shellQuote(dep.appDir)} && git fetch origin && git checkout ${shellQuote(dep.branch)} && git pull origin ${shellQuote(dep.branch)} && (${dep.buildCommand}) && pm2 reload ${shellQuote(dep.pm2Process)} && git rev-parse --short HEAD`;
      const res = await sshExec(sid, deployCmd, dep.appDir);
      const durationSecs = Math.max(1, Math.round((Date.now() - startMs) / 1000));
      const outputLines = [...res.stdout.split('\n'), ...res.stderr.split('\n')].map((l) => l.trim()).filter(Boolean).slice(-40);
      const sha = res.exitCode === 0 ? (res.stdout.trim().split('\n').pop()?.trim() || 'ok') : 'failed';

      setDeploymentRuns((prev) =>
        prev.map((r) =>
          r.id === runId
            ? {
                ...r,
                commitSha: sha,
                status: res.exitCode === 0 ? 'success' : 'failed',
                durationSecs,
                log: outputLines.length > 0 ? outputLines : [`Exited with code ${res.exitCode}`],
              }
            : r
        )
      );
      setDeployments((prev) =>
        prev.map((d) =>
          d.id === deploymentId
            ? {
                ...d,
                status: res.exitCode === 0 ? 'ready' : 'failed',
                previousReleaseSha: res.exitCode === 0 ? d.lastReleaseSha : d.previousReleaseSha,
                lastReleaseSha: res.exitCode === 0 ? sha : d.lastReleaseSha,
                lastDeployedAt: new Date().toISOString(),
              }
            : d
        )
      );
      appendAudit('deployment.run', dep.appName, res.exitCode === 0 ? 'ok' : 'failed', dep.serverId);
      notifyToast(res.exitCode === 0 ? 'success' : 'error', res.exitCode === 0 ? `Deployed ${dep.appName} (${sha}).` : `Deploy ${dep.appName} gagal.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDeployments((prev) => prev.map((d) => (d.id === deploymentId ? { ...d, status: 'failed' } : d)));
      setDeploymentRuns((prev) =>
        prev.map((r) => (r.id === runId ? { ...r, status: 'failed', log: [...r.log, msg] } : r))
      );
      notifyToast('error', msg);
    }
  };

  const rollbackDeployment = async (deploymentId: string) => {
    const dep = deployments.find((d) => d.id === deploymentId);
    if (!dep || dep.previousReleaseSha === 'none' || dep.previousReleaseSha === 'pending') return;
    const sid = sessionIdsRef.current[dep.serverId];
    if (!sid) {
      notifyToast('error', settings.language === 'id' ? 'Hubungkan server SSH terlebih dahulu untuk rollback.' : 'Connect SSH server first to rollback.');
      return;
    }
    try {
      const cmd = `cd ${shellQuote(dep.appDir)} && git checkout ${shellQuote(dep.previousReleaseSha)} && pm2 reload ${shellQuote(dep.pm2Process)}`;
      const res = await sshExec(sid, cmd, dep.appDir);
      if (res.exitCode !== 0) {
        throw new Error((res.stderr || res.stdout || 'Rollback gagal').trim());
      }
      setDeployments((prev) =>
        prev.map((d) =>
          d.id === deploymentId
            ? {
                ...d,
                lastReleaseSha: d.previousReleaseSha,
                previousReleaseSha: d.lastReleaseSha,
                lastDeployedAt: new Date().toISOString(),
              }
            : d
        )
      );
      appendAudit('deployment.rollback', dep.appName, 'ok', dep.serverId);
      notifyToast('warning', `Rolled back ${dep.appName} to ${dep.previousReleaseSha}.`);
    } catch (err) {
      notifyToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const toggleAlertRule = (id: string, field: 'enabled' | 'desktopToast' | 'telegramForward') => {
    setAlertRules((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: !r[field] } : r)));
  };

  const updateAlertRuleThreshold = (id: string, threshold: number) => {
    setAlertRules((prev) => prev.map((r) => (r.id === id ? { ...r, threshold } : r)));
  };

  const createLocalAccount: BotStationContextValue['createLocalAccount'] = async (
    displayName,
    email,
    password
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return settings.language === 'id' ? 'Masukkan email yang valid.' : 'Enter a valid email address.';
    }
    if (password.length < 6) {
      return settings.language === 'id'
        ? 'Password minimal 6 karakter.'
        : 'Password must be at least 6 characters.';
    }
    const { salt, hash } = await hashPassword(password);
    const next: LocalAccount = {
      email: cleanEmail,
      displayName: displayName.trim() || cleanEmail.split('@')[0],
      passwordSalt: salt,
      passwordHash: hash,
      totpEnabled: false,
      recoveryCodeHashes: [],
      createdAt: new Date().toISOString(),
    };
    setAccount(next);
    setIsLocked(false);
    setSettings((prev) => ({ ...prev, appLockEnabled: true }));
    appendAudit('auth.register', cleanEmail, 'ok');
    notifyToast(
      'success',
      settings.language === 'id'
        ? 'Akun lokal berhasil dibuat. Aktifkan Authenticator 2FA untuk keamanan ekstra!'
        : 'Local account created. Enable Authenticator 2FA for extra protection!'
    );
    return null;
  };

  const unlockAccount: BotStationContextValue['unlockAccount'] = async (
    email,
    password,
    totpOrRecovery
  ) => {
    if (!account) return { ok: false, error: 'No local account configured.' };
    if (email.trim().toLowerCase() !== account.email) {
      return {
        ok: false,
        error: settings.language === 'id' ? 'Email tidak cocok.' : 'Email does not match.',
      };
    }
    const passOk = await verifyPassword(password, account.passwordSalt, account.passwordHash);
    if (!passOk) {
      appendAudit('auth.unlock', account.email, 'failed');
      return {
        ok: false,
        error: settings.language === 'id' ? 'Password salah.' : 'Incorrect password.',
      };
    }
    if (account.totpEnabled && account.totpSecret) {
      const code = (totpOrRecovery ?? '').trim();
      if (!code) return { ok: false, needsTotp: true };
      const totpOk = await verifyTotpCode(account.totpSecret, code);
      let recoveryMatchedIdx = -1;
      if (!totpOk && account.recoveryCodeHashes.length > 0) {
        const candidateHash = await sha256Hex(code);
        recoveryMatchedIdx = account.recoveryCodeHashes.indexOf(candidateHash);
      }
      if (!totpOk && recoveryMatchedIdx === -1) {
        appendAudit('auth.2fa', account.email, 'failed');
        return {
          ok: false,
          needsTotp: true,
          error:
            settings.language === 'id'
              ? 'Kode Authenticator / pemulihan tidak valid.'
              : 'Invalid Authenticator or recovery code.',
        };
      }
      if (recoveryMatchedIdx >= 0) {
        setAccount((prev) =>
          prev
            ? {
                ...prev,
                recoveryCodeHashes: prev.recoveryCodeHashes.filter((_, i) => i !== recoveryMatchedIdx),
              }
            : null
        );
      }
    }
    setIsLocked(false);
    appendAudit('auth.unlock', account.email, 'ok');
    return { ok: true };
  };

  const lockApp = () => {
    if (!account) return;
    setIsLocked(true);
  };

  const removeLocalAccount = () => {
    setAccount(null);
    setIsLocked(false);
    setSettings((prev) => ({ ...prev, appLockEnabled: false }));
    appendAudit('auth.remove', 'local-account', 'ok');
    notifyToast(
      'info',
      settings.language === 'id' ? 'Akun lokal dihapus.' : 'Local account removed.'
    );
  };

  const enableTotp2fa = async (secret: string, recoveryCodes: string[]) => {
    if (!account) return;
    const hashes = await Promise.all(recoveryCodes.map((c) => sha256Hex(c)));
    setAccount((prev) =>
      prev ? { ...prev, totpEnabled: true, totpSecret: secret, recoveryCodeHashes: hashes } : null
    );
    appendAudit('auth.2fa_enable', account.email, 'ok');
    notifyToast(
      'success',
      settings.language === 'id'
        ? 'Authenticator 2FA berhasil diaktifkan!'
        : 'Authenticator 2FA enabled!'
    );
  };

  const disableTotp2fa = () => {
    if (!account) return;
    setAccount((prev) =>
      prev ? { ...prev, totpEnabled: false, totpSecret: undefined, recoveryCodeHashes: [] } : null
    );
    appendAudit('auth.2fa_disable', account.email, 'ok');
    notifyToast(
      'info',
      settings.language === 'id' ? 'Authenticator 2FA dinonaktifkan.' : 'Authenticator 2FA disabled.'
    );
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const resetWorkspace = () => {
    for (const sid of Object.values(sessionIdsRef.current)) {
      void sshDisconnect(sid).catch(() => {});
    }
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('botstation_workspace_v1');
    setServers([]);
    setActiveServerId('');
    setMetrics({});
    setProcesses([]);
    setLogs([]);
    setTerminalTabs([]);
    setBots([]);
    setApis([]);
    setSftp({});
    setDeployments([]);
    setDeploymentRuns([]);
    setNotifications([]);
    setAlertRules(INITIAL_ALERT_RULES);
    setAuditLogs([]);
    setSettings(INITIAL_SETTINGS);
    setAccount(null);
    setIsLocked(false);
    setSessionIds({});
    setSessionSecrets({});
    setLastErrorByServer({});
    setPm2InstalledByServer({});
    setSftpErrorByServer({});
    notifyToast(
      'info',
      settings.language === 'id' ? 'Workspace dikosongkan ke kondisi awal.' : 'Workspace cleared to clean empty state.'
    );
  };

  return (
    <BotStationContext.Provider
      value={{
        isTauri: isTauriRuntime(),
        route,
        setRoute,
        activeServerId,
        setActiveServerId,
        activeServer,
        servers,
        sessionIds,
        lastErrorByServer,
        pm2InstalledByServer,
        sftpLoadingByServer,
        sftpErrorByServer,
        metrics,
        processes,
        logs,
        logsPaused,
        setLogsPaused,
        terminalTabs,
        activeTerminalTabId,
        setActiveTerminalTabId,
        bots,
        apis,
        sftp,
        deployments,
        deploymentRuns,
        notifications,
        alertRules,
        auditLogs,
        settings,
        toasts,
        dismissToast,
        confirmDialog,
        requestConfirm: setConfirmDialog,
        closeConfirm: () => setConfirmDialog(null),
        notifyToast,
        saveServer,
        deleteServer,
        clearServerSecret,
        connectServer,
        disconnectServer,
        testServerConnection,
        refreshServerData,
        refreshPm2,
        controlProcess,
        addProcess,
        refreshLogs,
        clearLogs,
        addTerminalTab,
        closeTerminalTab,
        runTerminalCommand,
        saveBot,
        deleteBot,
        toggleBotStatus,
        pingBot,
        saveApiMonitor,
        deleteApiMonitor,
        probeApi,
        loadSftpDir,
        readSftpFile,
        createSftpFolder,
        saveSftpFile,
        uploadSftpBatch,
        deleteSftpEntry,
        chmodSftpEntry,
        renameSftpEntry,
        addDeployment,
        triggerDeployment,
        rollbackDeployment,
        markNotificationRead,
        markAllNotificationsRead,
        toggleAlertRule,
        updateAlertRuleThreshold,
        t,
        account,
        isLocked,
        createLocalAccount,
        unlockAccount,
        lockApp,
        removeLocalAccount,
        enableTotp2fa,
        disableTotp2fa,
        updateSettings,
        resetWorkspace,
        selectedLogProcess,
        setSelectedLogProcess,
      }}
    >
      {children}
    </BotStationContext.Provider>
  );
}

export function useBotStation(): BotStationContextValue {
  const ctx = useContext(BotStationContext);
  if (!ctx) throw new Error('useBotStation must be used inside BotStationProvider');
  return ctx;
}
