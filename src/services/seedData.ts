import type {
  AlertRule,
  ApiMonitor,
  AppNotification,
  AppSettings,
  AuditEntry,
  DeploymentConfig,
  DeploymentRun,
  LogLine,
  Pm2Process,
  ServerProfile,
  SftpNode,
  TelegramBot,
  VpsSnapshot,
} from '../types';

// Clean empty initial state — zero pre-seeded fake servers or simulated telemetry.
export const INITIAL_SERVERS: ServerProfile[] = [];
export const INITIAL_METRICS: Record<string, VpsSnapshot[]> = {};
export const INITIAL_PROCESSES: Pm2Process[] = [];
export const INITIAL_LOGS: LogLine[] = [];
export const INITIAL_BOTS: TelegramBot[] = [];
export const INITIAL_API_MONITORS: ApiMonitor[] = [];
export const INITIAL_SFTP: Record<string, SftpNode[]> = {};
export const INITIAL_DEPLOYMENTS: DeploymentConfig[] = [];
export const INITIAL_DEPLOYMENT_RUNS: DeploymentRun[] = [];
export const INITIAL_NOTIFICATIONS: AppNotification[] = [];
export const INITIAL_AUDIT_LOGS: AuditEntry[] = [];

export const INITIAL_ALERT_RULES: AlertRule[] = [
  { id: 'ar-1', label: 'High CPU utilization', metric: 'cpu', threshold: 85, enabled: true, desktopToast: true, telegramForward: true },
  { id: 'ar-2', label: 'Memory pressure', metric: 'memory', threshold: 90, enabled: true, desktopToast: true, telegramForward: true },
  { id: 'ar-3', label: 'Low disk space', metric: 'disk', threshold: 85, enabled: true, desktopToast: true, telegramForward: false },
  { id: 'ar-4', label: 'PM2 unexpected exit', metric: 'pm2_crash', threshold: 1, enabled: true, desktopToast: true, telegramForward: true },
  { id: 'ar-5', label: 'API endpoint down', metric: 'api_down', threshold: 1, enabled: true, desktopToast: true, telegramForward: true },
];

export const INITIAL_SETTINGS: AppSettings = {
  theme: 'dark',
  language: 'id',
  appLockEnabled: false,
  pollIntervalSecs: 5,
  sshKeepAliveSecs: 30,
  strictHostKeyCheck: true,
  terminalFontSize: 13,
  terminalWordWrap: true,
  allowPrivateApiProbes: false,
  requireTypeConfirmForServerDelete: true,
  desktopNotifications: true,
  redactSensitiveLogs: true,
};
