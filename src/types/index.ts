export type RouteId =
  | 'dashboard'
  | 'servers'
  | 'processes'
  | 'terminal'
  | 'logs'
  | 'bots'
  | 'apis'
  | 'sftp'
  | 'deployments'
  | 'notifications'
  | 'settings';

export type AuthMethod = 'key' | 'agent' | 'password';
export type ConnectionState = 'connected' | 'disconnected' | 'unreachable';
export type Pm2Status = 'online' | 'stopped' | 'errored' | 'restarting';
export type Pm2Action = 'start' | 'stop' | 'restart' | 'reload' | 'delete';
export type LogLevel = 'info' | 'warn' | 'error';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type ThemeMode = 'dark' | 'light';
export type Language = 'id' | 'en';

export interface LocalAccount {
  email: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  totpEnabled: boolean;
  totpSecret?: string;
  recoveryCodeHashes: string[];
  createdAt: string;
}

export interface ServerProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authMethod: AuthMethod;
  keyPath?: string;
  hasSavedSecret?: boolean;
  region: string;
  tags: string[];
  hostFingerprint: string;
  connectionState: ConnectionState;
  osInfo: string;
  cpuCores: number;
  homeDir?: string;
  lastConnectedAt?: string;
  createdAt: string;
}

export interface VpsSnapshot {
  timestamp: string;
  cpuPercent: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  diskUsedGb: number;
  diskTotalGb: number;
  loadAvg: [number, number, number];
  uptimeSeconds: number;
  netRxKbps: number;
  netTxKbps: number;
}

export interface Pm2Process {
  id: string;
  pmId: number;
  serverId: string;
  name: string;
  namespace: string;
  status: Pm2Status;
  mode: 'fork' | 'cluster';
  cpu: number;
  memoryMb: number;
  restarts: number;
  uptimeSeconds: number;
  pid: number;
  interpreter: string;
  scriptPath: string;
  cwd: string;
}

export interface LogLine {
  id: string;
  timestamp: string;
  serverId: string;
  processName: string;
  level: LogLevel;
  message: string;
}

export interface TerminalEntry {
  id: string;
  type: 'command' | 'stdout' | 'stderr' | 'system';
  text: string;
  timestamp: string;
}

export interface TerminalTab {
  id: string;
  title: string;
  serverId: string;
  cwd: string;
  entries: TerminalEntry[];
  history: string[];
}

export interface TelegramBot {
  id: string;
  name: string;
  handle: string;
  serverId: string;
  pm2Process: string;
  mode: 'webhook' | 'polling';
  webhookUrl?: string;
  status: 'online' | 'stopped' | 'error';
  messagesPerMin: number;
  avgLatencyMs: number;
  lastUpdateAt: string;
  tokenStoredInVault: boolean;
  alertsEnabled: boolean;
}

export interface ApiMonitor {
  id: string;
  name: string;
  url: string;
  method: 'GET' | 'HEAD';
  expectedStatus: number;
  intervalSecs: number;
  serverId?: string;
  status: 'up' | 'degraded' | 'down';
  lastStatusCode: number | null;
  lastLatencyMs: number;
  uptimePercent: number;
  historyMs: number[];
  lastCheckedAt: string;
}

export interface SftpNode {
  path: string;
  name: string;
  parentPath: string;
  isDir: boolean;
  sizeBytes: number;
  permissions: string;
  modifiedAt: string;
  content?: string;
}

export interface DeploymentConfig {
  id: string;
  serverId: string;
  appName: string;
  repoUrl: string;
  appDir: string;
  branch: string;
  buildCommand: string;
  pm2Process: string;
  lastReleaseSha: string;
  previousReleaseSha: string;
  lastDeployedAt: string;
  status: 'ready' | 'running' | 'failed';
}

export interface DeploymentRun {
  id: string;
  deploymentId: string;
  appName: string;
  serverId: string;
  branch: string;
  commitSha: string;
  status: 'success' | 'running' | 'failed' | 'rolled_back';
  startedAt: string;
  durationSecs: number;
  log: string[];
}

export interface AppNotification {
  id: string;
  severity: AlertSeverity;
  title: string;
  body: string;
  serverId?: string;
  timestamp: string;
  read: boolean;
}

export interface AlertRule {
  id: string;
  label: string;
  metric: 'cpu' | 'memory' | 'disk' | 'pm2_crash' | 'api_down';
  threshold: number;
  enabled: boolean;
  desktopToast: boolean;
  telegramForward: boolean;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  serverId?: string;
  action: string;
  target: string;
  outcome: 'ok' | 'blocked' | 'failed';
}

export interface AppSettings {
  theme: ThemeMode;
  language: Language;
  appLockEnabled: boolean;
  pollIntervalSecs: number;
  sshKeepAliveSecs: number;
  strictHostKeyCheck: boolean;
  terminalFontSize: number;
  terminalWordWrap: boolean;
  allowPrivateApiProbes: boolean;
  requireTypeConfirmForServerDelete: boolean;
  desktopNotifications: boolean;
  redactSensitiveLogs: boolean;
}

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  requireText?: string;
  danger?: boolean;
  onConfirm: () => void;
}
