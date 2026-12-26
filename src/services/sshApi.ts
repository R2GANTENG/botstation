import type { AuthMethod, LogLine, Pm2Action, Pm2Process, SftpNode, VpsSnapshot } from '../types';
import type { ServerProfile } from '../types';
import { invokeTauri, isTauriRuntime } from './tauriBridge';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const contentType = res.headers.get('content-type') ?? '';
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Gagal menghubungi backend SSH.`);
    }
    throw new Error(
      `Respons backend SSH bukan JSON valid (HTTP ${res.status}; Content-Type: ${contentType || 'unknown'}). Pastikan backend server.ts berjalan dan endpoint API mengarah ke sana.`
    );
  }
  if (!res.ok) {
    const errMsg =
      isRecord(data) && typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `HTTP ${res.status}: Gagal menghubungi backend SSH.`;
    throw new Error(errMsg);
  }
  if (!isRecord(data)) {
    throw new Error(`Respons backend SSH tidak valid (HTTP ${res.status}): objek JSON diharapkan.`);
  }
  return data as T;
}

export interface ConnectPayload {
  server: ServerProfile;
  saveSecret?: boolean;
  host: string;
  port: number;
  username: string;
  authMethod: AuthMethod;
  password?: string;
  privateKey?: string;
  passphrase?: string;
}

export interface ConnectResponse {
  sessionId: string;
  host: string;
  port: number;
  username: string;
  hostFingerprint: string;
  osInfo: string;
  cpuCores: number;
  homeDir: string;
}

export async function sshConnect(payload: ConnectPayload): Promise<ConnectResponse> {
  if (isTauriRuntime()) {
    const server = payload.server;
    const response = await invokeTauri<ConnectResponse>('connect_server', {
      server: {
        id: server.id,
        name: server.name,
        host: server.host,
        port: server.port,
        username: server.username,
        authMethod: server.authMethod,
        keyPath: server.keyPath ?? null,
        region: server.region,
        tags: server.tags,
        hostFingerprint:
          server.hostFingerprint === 'Belum diverifikasi' ? null : server.hostFingerprint,
        lastConnectedAt: server.lastConnectedAt ?? null,
        createdAt: server.createdAt,
      },
      password: payload.password ?? null,
      privateKey: payload.privateKey ?? null,
      passphrase: payload.passphrase ?? null,
      persistSecret: payload.saveSecret ?? false,
    });
    return response;
  }
  const response = await postJson<ConnectResponse>('/api/ssh/connect', { ...payload });
  if (
    typeof response.sessionId !== 'string' ||
    typeof response.host !== 'string' ||
    typeof response.port !== 'number' ||
    typeof response.username !== 'string' ||
    typeof response.hostFingerprint !== 'string' ||
    typeof response.osInfo !== 'string' ||
    typeof response.cpuCores !== 'number' ||
    typeof response.homeDir !== 'string'
  ) {
    throw new Error('Respons backend koneksi SSH tidak lengkap. Pastikan server.ts yang berjalan sesuai dengan versi aplikasi.');
  }
  return response;
}

export function sshDisconnect(sessionId: string): Promise<{ ok: boolean }> {
  if (isTauriRuntime()) {
    return invokeTauri<void>('disconnect_server', { serverId: sessionId }).then(() => ({ ok: true }));
  }
  return postJson<{ ok: boolean }>('/api/ssh/disconnect', { sessionId });
}

export async function sshFetchMetrics(
  sessionId: string
): Promise<{ snapshot: VpsSnapshot; cpuCores: number; osInfo: string }> {
  if (isTauriRuntime()) {
    const metrics = await invokeTauri<{
      cpuPercent: number;
      memoryUsedGb: number;
      memoryTotalGb: number;
      diskUsedGb: number;
      diskTotalGb: number;
      loadAvg: [number, number, number];
      uptimeSeconds: number;
      netRxKbps: number;
      netTxKbps: number;
      osInfo: string;
    }>('fetch_vps_metrics', { serverId: sessionId });
    return {
      snapshot: {
        timestamp: new Date().toISOString(),
        cpuPercent: metrics.cpuPercent,
        memoryUsedGb: metrics.memoryUsedGb,
        memoryTotalGb: metrics.memoryTotalGb,
        diskUsedGb: metrics.diskUsedGb,
        diskTotalGb: metrics.diskTotalGb,
        loadAvg: metrics.loadAvg,
        uptimeSeconds: metrics.uptimeSeconds,
        netRxKbps: metrics.netRxKbps,
        netTxKbps: metrics.netTxKbps,
      },
      cpuCores: 1,
      osInfo: metrics.osInfo,
    };
  }
  const response = await postJson<{ snapshot: VpsSnapshot; cpuCores: number; osInfo: string }>(
    '/api/ssh/metrics',
    { sessionId }
  );
  const snapshot = response.snapshot;
  const numericFields = [
    'cpuPercent',
    'memoryUsedGb',
    'memoryTotalGb',
    'diskUsedGb',
    'diskTotalGb',
    'uptimeSeconds',
    'netRxKbps',
    'netTxKbps',
  ];
  if (
    !isRecord(snapshot) ||
    typeof snapshot.timestamp !== 'string' ||
    numericFields.some((field) => typeof snapshot[field] !== 'number' || !Number.isFinite(snapshot[field])) ||
    !Array.isArray(snapshot.loadAvg) ||
    snapshot.loadAvg.length !== 3 ||
    !snapshot.loadAvg.every((value) => typeof value === 'number' && Number.isFinite(value))
  ) {
    throw new Error('Respons backend metrik VPS tidak valid. Pastikan server.ts yang berjalan sesuai dengan versi aplikasi.');
  }
  return response;
}

export async function sshListPm2(
  sessionId: string,
  serverId: string
): Promise<{ installed: boolean; processes: Pm2Process[] }> {
  if (isTauriRuntime()) {
    const nativeProcesses = await invokeTauri<Array<{
      pmId: number;
      name: string;
      namespace: string;
      status: string;
      mode: string;
      cpu: number;
      memoryMb: number;
      restarts: number;
      uptimeMs: number;
      pid: number;
      interpreter: string;
      scriptPath: string;
      cwd: string;
    }>>('list_pm2_processes', { serverId });
    if (!Array.isArray(nativeProcesses)) {
      throw new Error('Respons Tauri PM2 tidak valid: daftar proses tidak ditemukan.');
    }
    return {
      installed: true,
      processes: nativeProcesses.map((process) => ({
        id: `${serverId}-${process.pmId}`,
        pmId: process.pmId,
        serverId,
        name: process.name,
        namespace: process.namespace,
        status: process.status === 'online' ? 'online' : process.status === 'stopped' ? 'stopped' : 'errored',
        mode: process.mode === 'cluster' ? 'cluster' : 'fork',
        cpu: process.cpu,
        memoryMb: process.memoryMb,
        restarts: process.restarts,
        uptimeSeconds: Math.max(0, Math.floor(process.uptimeMs / 1000)),
        pid: process.pid,
        interpreter: process.interpreter,
        scriptPath: process.scriptPath,
        cwd: process.cwd,
      })),
    };
  }
  const response = await postJson<{ installed: boolean; processes: Pm2Process[] }>('/api/ssh/pm2/list', {
    sessionId,
    serverId,
  });
  if (!Array.isArray(response.processes)) {
    throw new Error('Respons backend PM2 tidak valid: daftar proses tidak ditemukan.');
  }
  return response;
}

export function sshPm2Action(
  sessionId: string,
  action: Pm2Action,
  target: string
): Promise<{ ok: boolean; output: string }> {
  if (isTauriRuntime()) {
    return invokeTauri<string>('control_pm2_process', {
      serverId: sessionId,
      processName: target,
      action,
      confirmed: action === 'delete',
    }).then((output) => ({ ok: true, output }));
  }
  return postJson('/api/ssh/pm2/action', { sessionId, action, target });
}

export function sshPm2Start(
  sessionId: string,
  payload: {
    name: string;
    scriptPath: string;
    namespace: string;
    mode: 'fork' | 'cluster';
    interpreter: string;
  }
): Promise<{ ok: boolean; output: string }> {
  if (isTauriRuntime()) {
    return invokeTauri<string>('start_pm2_process', {
      serverId: sessionId,
      name: payload.name,
      scriptPath: payload.scriptPath,
      namespace: payload.namespace,
      mode: payload.mode,
      interpreter: payload.interpreter,
    }).then((output) => ({ ok: true, output }));
  }
  return postJson('/api/ssh/pm2/start', { sessionId, ...payload });
}

export async function sshPm2Logs(
  sessionId: string,
  serverId: string,
  processName?: string,
  lines = 80
): Promise<{ installed: boolean; logs: LogLine[] }> {
  if (isTauriRuntime()) {
    const output = await invokeTauri<string>('fetch_pm2_logs', {
      serverId,
      processName: processName ?? 'all',
      lines,
    });
    const timestamp = new Date().toISOString();
    return {
      installed: true,
      logs: output
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(-lines)
        .map((message, index) => ({
          id: `${serverId}-native-log-${Date.now()}-${index}`,
          timestamp,
          serverId,
          processName: processName ?? 'all',
          level: /\b(error|err)\b/i.test(message) ? 'error' : 'info',
          message,
        })),
    };
  }
  return postJson('/api/ssh/pm2/logs', { sessionId, serverId, processName, lines });
}

export async function sshExec(
  sessionId: string,
  command: string,
  cwd?: string
): Promise<{ stdout: string; stderr: string; exitCode: number; cwd: string }> {
  if (isTauriRuntime()) {
    const result = await invokeTauri<{ stdout: string; stderr: string; exitCode: number; cwd: string }>(
      'run_terminal_command',
      { serverId: sessionId, sessionId, command, cwd }
    );
    return result;
  }
  return postJson('/api/ssh/exec', { sessionId, command, cwd });
}

export function sshSftpList(
  sessionId: string,
  targetPath: string
): Promise<{ path: string; entries: SftpNode[] }> {
  if (isTauriRuntime()) {
    return invokeTauri<Array<{
      name: string;
      path: string;
      isDir: boolean;
      sizeBytes: number;
      permissions: string;
      modifiedEpoch: number;
    }>>('list_sftp_dir', { serverId: sessionId, baseDir: null, targetPath }).then((entries) => ({
      path: targetPath,
      entries: entries.map((entry) => ({
        ...entry,
        parentPath: targetPath,
        modifiedAt: new Date(entry.modifiedEpoch * 1000).toISOString(),
      })),
    }));
  }
  return postJson('/api/ssh/sftp/list', { sessionId, path: targetPath });
}

export function sshSftpRead(
  sessionId: string,
  filePath: string
): Promise<{ path: string; content: string; sizeBytes: number }> {
  if (isTauriRuntime()) {
    return invokeTauri<string>('read_sftp_file', {
      serverId: sessionId,
      baseDir: null,
      targetPath: filePath,
    }).then((content) => ({ path: filePath, content, sizeBytes: new TextEncoder().encode(content).length }));
  }
  return postJson('/api/ssh/sftp/read', { sessionId, path: filePath });
}

export function sshSftpWrite(
  sessionId: string,
  filePath: string,
  content: string,
  isBase64 = false
): Promise<{ ok: boolean; path: string; sizeBytes: number }> {
  if (isTauriRuntime()) {
    return invokeTauri<void>('write_sftp_file', {
      serverId: sessionId,
      baseDir: null,
      targetPath: filePath,
      contents: content,
      isBase64,
    }).then(() => ({ ok: true, path: filePath, sizeBytes: new TextEncoder().encode(content).length }));
  }
  return postJson('/api/ssh/sftp/write', { sessionId, path: filePath, content, isBase64 });
}

export function sshSftpMkdir(
  sessionId: string,
  dirPath: string
): Promise<{ ok: boolean; path: string }> {
  if (isTauriRuntime()) {
    return invokeTauri<void>('make_sftp_dir', { serverId: sessionId, baseDir: null, targetPath: dirPath })
      .then(() => ({ ok: true, path: dirPath }));
  }
  return postJson('/api/ssh/sftp/mkdir', { sessionId, path: dirPath });
}

export function sshSftpDelete(
  sessionId: string,
  targetPath: string,
  isDir: boolean
): Promise<{ ok: boolean }> {
  if (isTauriRuntime()) {
    return invokeTauri<void>('delete_sftp_entry', {
      serverId: sessionId,
      baseDir: null,
      targetPath,
      isDir,
      confirmed: true,
    }).then(() => ({ ok: true }));
  }
  return postJson('/api/ssh/sftp/delete', { sessionId, path: targetPath, isDir });
}

export function sshSftpRename(
  sessionId: string,
  fromPath: string,
  toPath: string
): Promise<{ ok: boolean; path: string }> {
  if (isTauriRuntime()) {
    return invokeTauri<void>('rename_sftp_entry', {
      serverId: sessionId,
      baseDir: null,
      fromPath,
      toPath,
    }).then(() => ({ ok: true, path: toPath }));
  }
  return postJson('/api/ssh/sftp/rename', { sessionId, fromPath, toPath });
}

export function sshSftpChmod(
  sessionId: string,
  targetPath: string,
  mode: string
): Promise<{ ok: boolean }> {
  if (isTauriRuntime()) {
    return invokeTauri<void>('chmod_sftp_entry', {
      serverId: sessionId,
      baseDir: null,
      targetPath,
      octalMode: mode,
    }).then(() => ({ ok: true }));
  }
  return postJson('/api/ssh/sftp/chmod', { sessionId, path: targetPath, mode });
}

export function sshSftpUploadBatch(
  sessionId: string,
  targetDir: string,
  items: Array<{ relativePath: string; content: string; isBase64?: boolean }>
): Promise<{ ok: boolean; uploaded: number; targetDir: string }> {
  if (isTauriRuntime()) {
    return invokeTauri<number>('upload_sftp_batch', { serverId: sessionId, targetDir, items })
      .then((uploaded) => ({ ok: true, uploaded, targetDir }));
  }
  return postJson('/api/ssh/sftp/upload-batch', { sessionId, targetDir, items });
}
