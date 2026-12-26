import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { Client } from 'ssh2';
import type { ClientChannel, SFTPWrapper } from 'ssh2';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const SESSION_TTL_MS = 30 * 60 * 1000;
const CONNECT_TIMEOUT_MS = 12_000;
const EXEC_TIMEOUT_MS = 20_000;
const MAX_READ_BYTES = 2 * 1024 * 1024;
const MAX_SESSIONS = 40;

interface SshSession {
  id: string;
  conn: Client;
  host: string;
  port: number;
  username: string;
  fingerprint: string;
  osInfo: string;
  cpuCores: number;
  homeDir: string;
  createdAt: number;
  lastUsedAt: number;
  prevNetBytes: { rx: number; tx: number; ts: number } | null;
}

const sessions = new Map<string, SshSession>();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now - session.lastUsedAt > SESSION_TTL_MS) {
      try {
        session.conn.end();
      } catch {
        // Ignore close errors
      }
      sessions.delete(id);
    }
  }
}, 60_000);
cleanupTimer.unref();

const HOST_RE = /^[a-zA-Z0-9._:-]{1,253}$/;
const USER_RE = /^[a-zA-Z0-9._-]{1,64}$/;
const OCTAL_RE = /^[0-7]{3,4}$/;
const PM2_ACTIONS = new Set(['start', 'stop', 'restart', 'reload', 'delete']);
const PM2_TARGET_RE = /^[a-zA-Z0-9._:/-]{1,128}$/;

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function normalizePosixPath(input: string): string {
  const raw = (input || '/').replace(/\\/g, '/');
  const segments = raw.split('/');
  const stack: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      stack.pop();
    } else {
      stack.push(seg);
    }
  }
  return stack.length === 0 ? '/' : `/${stack.join('/')}`;
}

function validateRemoteHost(raw: unknown): { ok: true; host: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Host/IP VPS wajib diisi.' };
  const host = raw.trim().replace(/^\[|\]$/g, '');
  if (!host || !HOST_RE.test(host)) {
    return { ok: false, error: 'Format IP VPS atau hostname tidak valid.' };
  }
  const lower = host.toLowerCase();
  if (
    lower === 'metadata.google.internal' ||
    lower === '169.254.169.254' ||
    lower.startsWith('169.254.') ||
    lower === '100.100.100.200' ||
    lower === '0.0.0.0'
  ) {
    return { ok: false, error: 'Alamat metadata atau alamat tidak valid diblokir demi keamanan.' };
  }
  return { ok: true, host };
}

function sanitizeErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? 'Unknown SSH error');
  return msg.replace(/(password|passphrase|private.?key)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]').slice(0, 400);
}

function formatFriendlySshError(err: unknown, host: string, port: number): string {
  const raw = sanitizeErrorMessage(err);
  const lower = raw.toLowerCase();
  if (lower.includes('all configured authentication methods failed')) {
    return `Autentikasi SSH ditolak oleh ${host}:${port}. Periksa username, password, atau private key.`;
  }
  if (lower.includes('econnrefused')) {
    return `Koneksi ditolak oleh ${host}:${port} (ECONNREFUSED). Pastikan SSH aktif di port ${port}.`;
  }
  if (lower.includes('timed out') || lower.includes('etimedout')) {
    return `Koneksi ke ${host}:${port} timeout. Pastikan IP/port benar dan firewall mengizinkan akses SSH.`;
  }
  if (lower.includes('enotfound')) {
    return `Host "${host}" tidak ditemukan (DNS ENOTFOUND).`;
  }
  if (lower.includes('ehostunreach') || lower.includes('enetunreach')) {
    return `Server ${host}:${port} tidak dapat dijangkau dari jaringan ini (${raw}).`;
  }
  return raw;
}

function execCommand(
  conn: Client,
  command: string,
  timeoutMs = EXEC_TIMEOUT_MS
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };

    timer = setTimeout(() => {
      finish(() => reject(new Error(`Perintah SSH melebihi batas waktu (${Math.round(timeoutMs / 1000)}s).`)));
    }, timeoutMs);

    conn.exec(command, (err: Error | undefined, stream: ClientChannel) => {
      if (err) {
        return finish(() => reject(err));
      }
      const outChunks: Buffer[] = [];
      const errChunks: Buffer[] = [];
      let totalBytes = 0;
      const maxOutputBytes = 4 * 1024 * 1024;

      stream.on('data', (chunk: Buffer) => {
        if (totalBytes < maxOutputBytes) {
          outChunks.push(chunk);
          totalBytes += chunk.length;
        }
      });
      stream.stderr.on('data', (chunk: Buffer) => {
        if (totalBytes < maxOutputBytes) {
          errChunks.push(chunk);
          totalBytes += chunk.length;
        }
      });
      stream.on('error', (streamErr: Error) => {
        finish(() => reject(streamErr));
      });
      stream.on('close', (code: number | null) => {
        finish(() =>
          resolve({
            stdout: Buffer.concat(outChunks).toString('utf8'),
            stderr: Buffer.concat(errChunks).toString('utf8'),
            exitCode: typeof code === 'number' ? code : 0,
          })
        );
      });
    });
  });
}

function getSftp(conn: Client): Promise<SFTPWrapper> {
  return new Promise((resolve, reject) => {
    conn.sftp((err: Error | undefined, sftp: SFTPWrapper) => {
      if (err) reject(err);
      else resolve(sftp);
    });
  });
}

function sftpEnsureDir(sftp: SFTPWrapper, dirPath: string): Promise<void> {
  const norm = normalizePosixPath(dirPath);
  if (norm === '/') return Promise.resolve();
  const segments = norm.split('/').filter(Boolean);
  let chain = Promise.resolve();
  let current = '';
  for (const seg of segments) {
    current = `${current}/${seg}`;
    const target = current;
    chain = chain.then(
      () =>
        new Promise<void>((resolve, reject) => {
          sftp.stat(target, (statErr) => {
            if (!statErr) return resolve();
            sftp.mkdir(target, (mkdirErr) => {
              if (!mkdirErr) return resolve();
              // Double-check if created concurrently
              sftp.stat(target, (retryErr) => {
                if (!retryErr) resolve();
                else reject(mkdirErr);
              });
            });
          });
        })
    );
  }
  return chain;
}

function requireSession(req: Request, res: Response): SshSession | null {
  const rawId = req.body?.sessionId;
  if (typeof rawId !== 'string' || !rawId.trim()) {
    res.status(401).json({ error: 'Belum terhubung ke sesi SSH aktif. Klik Connect terlebih dahulu.' });
    return null;
  }
  const session = sessions.get(rawId);
  if (!session) {
    res.status(401).json({ error: 'Sesi SSH sudah berakhir atau terputus. Silakan hubungkan ulang.' });
    return null;
  }
  session.lastUsedAt = Date.now();
  return session;
}

async function probeMetrics(session: SshSession) {
  const script = [
    'LC_ALL=C',
    'read -r _ u1 n1 s1 i1 w1 q1 sq1 st1 _ < /proc/stat || true',
    'sleep 0.2',
    'read -r _ u2 n2 s2 i2 w2 q2 sq2 st2 _ < /proc/stat || true',
    'echo "===CPU==="',
    'echo "$u1 $n1 $s1 $i1 $w1 $q1 $sq1 $st1"',
    'echo "$u2 $n2 $s2 $i2 $w2 $q2 $sq2 $st2"',
    'echo "===MEM==="',
    'grep -E "^(MemTotal|MemAvailable):" /proc/meminfo || true',
    'echo "===DISK==="',
    'df -B1 / 2>/dev/null | tail -n 1 || true',
    'echo "===UPTIME==="',
    'cat /proc/uptime 2>/dev/null || echo "0 0"',
    'echo "===LOAD==="',
    'cat /proc/loadavg 2>/dev/null || echo "0 0 0"',
    'echo "===NET==="',
    'cat /proc/net/dev 2>/dev/null | tail -n +3 || true',
    'echo "===CORES==="',
    'nproc 2>/dev/null || echo 1',
    'echo "===OS==="',
    '(grep -m1 "^PRETTY_NAME=" /etc/os-release 2>/dev/null | cut -d= -f2- | tr -d \'"\' || true)',
    'uname -sr 2>/dev/null || true',
  ].join('\n');

  const { stdout } = await execCommand(session.conn, script, 12_000);
  const sections: Record<string, string[]> = {};
  let active = '';
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim();
    const match = trimmed.match(/^===([A-Z]+)===$/);
    if (match) {
      active = match[1];
      sections[active] = [];
    } else if (active && trimmed) {
      sections[active].push(trimmed);
    }
  }

  // CPU%
  let cpuPercent = 0;
  const cpuLines = sections.CPU ?? [];
  if (cpuLines.length >= 2) {
    const a = cpuLines[0].split(/\s+/).map(Number);
    const b = cpuLines[1].split(/\s+/).map(Number);
    const sumA = a.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
    const sumB = b.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
    const idleA = (a[3] || 0) + (a[4] || 0);
    const idleB = (b[3] || 0) + (b[4] || 0);
    const totalDelta = sumB - sumA;
    const idleDelta = idleB - idleA;
    if (totalDelta > 0) {
      cpuPercent = Math.max(0, Math.min(100, +(((totalDelta - idleDelta) / totalDelta) * 100).toFixed(1)));
    }
  }

  // Memory (kB -> GB)
  let memTotalKb = 0;
  let memAvailKb = 0;
  for (const line of sections.MEM ?? []) {
    const m = line.match(/^(MemTotal|MemAvailable):\s+(\d+)/);
    if (m) {
      if (m[1] === 'MemTotal') memTotalKb = Number(m[2]);
      if (m[1] === 'MemAvailable') memAvailKb = Number(m[2]);
    }
  }
  const memoryTotalGb = +(memTotalKb / 1024 / 1024).toFixed(2);
  const memoryUsedGb = +(Math.max(0, memTotalKb - memAvailKb) / 1024 / 1024).toFixed(2);

  // Disk (bytes -> GB)
  let diskTotalGb = 0;
  let diskUsedGb = 0;
  const diskLine = (sections.DISK ?? [])[0];
  if (diskLine) {
    const parts = diskLine.split(/\s+/);
    const totalB = Number(parts[1]);
    const usedB = Number(parts[2]);
    if (Number.isFinite(totalB) && totalB > 0) diskTotalGb = +(totalB / 1024 ** 3).toFixed(1);
    if (Number.isFinite(usedB) && usedB >= 0) diskUsedGb = +(usedB / 1024 ** 3).toFixed(1);
  }

  // Uptime & load
  const uptimeSeconds = Math.floor(Number((sections.UPTIME ?? ['0'])[0].split(/\s+/)[0]) || 0);
  const loadParts = (sections.LOAD ?? ['0 0 0'])[0].split(/\s+/).map(Number);
  const loadAvg: [number, number, number] = [
    Number.isFinite(loadParts[0]) ? +loadParts[0].toFixed(2) : 0,
    Number.isFinite(loadParts[1]) ? +loadParts[1].toFixed(2) : 0,
    Number.isFinite(loadParts[2]) ? +loadParts[2].toFixed(2) : 0,
  ];

  // Network rate KB/s (exclude loopback)
  let totalRx = 0;
  let totalTx = 0;
  for (const line of sections.NET ?? []) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const iface = line.slice(0, colonIdx).trim();
    if (iface === 'lo') continue;
    const nums = line.slice(colonIdx + 1).trim().split(/\s+/).map(Number);
    if (nums.length >= 9) {
      totalRx += Number.isFinite(nums[0]) ? nums[0] : 0;
      totalTx += Number.isFinite(nums[8]) ? nums[8] : 0;
    }
  }
  const now = Date.now();
  let netRxKbps = 0;
  let netTxKbps = 0;
  if (session.prevNetBytes) {
    const dt = (now - session.prevNetBytes.ts) / 1000;
    if (dt > 0.2) {
      netRxKbps = Math.max(0, +((totalRx - session.prevNetBytes.rx) / 1024 / dt).toFixed(1));
      netTxKbps = Math.max(0, +((totalTx - session.prevNetBytes.tx) / 1024 / dt).toFixed(1));
    }
  }
  session.prevNetBytes = { rx: totalRx, tx: totalTx, ts: now };

  const cpuCores = Math.max(1, Number((sections.CORES ?? ['1'])[0]) || 1);
  const osLines = sections.OS ?? [];
  const osInfo = osLines.length >= 2 ? `${osLines[0]} · ${osLines[1]}` : osLines[0] || session.osInfo || 'Linux';

  session.cpuCores = cpuCores;
  session.osInfo = osInfo;

  return {
    snapshot: {
      timestamp: new Date().toISOString(),
      cpuPercent,
      memoryUsedGb,
      memoryTotalGb,
      diskUsedGb,
      diskTotalGb,
      loadAvg,
      uptimeSeconds,
      netRxKbps,
      netTxKbps,
    },
    cpuCores,
    osInfo,
  };
}

function parsePm2List(raw: string, serverId: string) {
  let arr: unknown;
  try {
    arr = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const now = Date.now();
  return arr.map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    const env = (rec.pm2_env ?? {}) as Record<string, unknown>;
    const monit = (rec.monit ?? {}) as Record<string, unknown>;
    const rawStatus = String(env.status ?? 'stopped').toLowerCase();
    const status =
      rawStatus === 'online'
        ? 'online'
        : rawStatus === 'errored' || rawStatus === 'error'
        ? 'errored'
        : rawStatus === 'launching' || rawStatus === 'restarting'
        ? 'restarting'
        : 'stopped';
    const pmUptime = Number(env.pm_uptime ?? 0);
    const uptimeSeconds = status === 'online' && pmUptime > 0 ? Math.max(0, Math.floor((now - pmUptime) / 1000)) : 0;
    const pmId = Number(rec.pm_id ?? 0);
    const name = String(rec.name ?? `proc-${pmId}`);
    return {
      id: `${serverId}-pm2-${pmId}-${name}`,
      pmId,
      serverId,
      name,
      namespace: String(env.namespace ?? 'default'),
      status,
      mode: String(env.exec_mode ?? '').includes('cluster') ? 'cluster' : 'fork',
      cpu: Number(monit.cpu ?? 0),
      memoryMb: +((Number(monit.memory ?? 0)) / (1024 * 1024)).toFixed(1),
      restarts: Number(env.restart_time ?? 0),
      uptimeSeconds,
      pid: Number(rec.pid ?? 0),
      interpreter: String(env.exec_interpreter ?? 'node'),
      scriptPath: String(env.pm_exec_path ?? ''),
      cwd: String(env.pm_cwd ?? ''),
    };
  });
}

function parsePm2Logs(raw: string, serverId: string) {
  const lines = raw.split('\n');
  const results: Array<{
    id: string;
    timestamp: string;
    serverId: string;
    processName: string;
    level: 'info' | 'warn' | 'error';
    message: string;
  }> = [];
  const nowIso = new Date().toISOString();

  for (const line of lines) {
    const trimmed = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
    if (!trimmed) continue;
    // Skip PM2 header lines
    if (/^\[(TAILING|PM2)\]/.test(trimmed) || trimmed.startsWith('last ') || trimmed.startsWith('/root/.pm2/')) {
      continue;
    }
    const match = trimmed.match(/^(\d+\|[^|]+?)\s*\|\s*(.*)$/);
    const procName = match ? match[1].trim() : 'pm2';
    const message = match ? match[2].trim() : trimmed;
    const lower = message.toLowerCase();
    const level: 'info' | 'warn' | 'error' =
      lower.includes('error') || lower.includes('err!') || lower.includes('exception') || lower.includes('econnrefused')
        ? 'error'
        : lower.includes('warn')
        ? 'warn'
        : 'info';
    results.push({
      id: `log-${crypto.randomBytes(6).toString('hex')}`,
      timestamp: nowIso,
      serverId,
      processName: procName,
      level,
      message,
    });
  }
  return results.slice(-200);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'ssh2-backend',
      activeSessions: sessions.size,
      node: process.version,
    });
  });

  app.post('/api/ssh/connect', async (req, res) => {
    const hostCheck = validateRemoteHost(req.body?.host);
    if (!hostCheck.ok) {
      return res.status(400).json({ error: hostCheck.error });
    }
    const port = Number(req.body?.port ?? 22);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return res.status(400).json({ error: 'Port SSH harus angka antara 1 sampai 65535.' });
    }
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (!USER_RE.test(username)) {
      return res.status(400).json({ error: 'Username SSH tidak valid.' });
    }

    const authMethod = req.body?.authMethod === 'key' ? 'key' : req.body?.authMethod === 'agent' ? 'agent' : 'password';
    const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
    const privateKey = typeof req.body?.privateKey === 'string' ? req.body.privateKey.trim() : undefined;
    const passphrase = typeof req.body?.passphrase === 'string' && req.body.passphrase.length > 0 ? req.body.passphrase : undefined;

    if (authMethod === 'password' && !password) {
      return res.status(400).json({ error: 'Password VPS wajib diisi untuk login password.' });
    }
    if (authMethod === 'key' && !privateKey) {
      return res.status(400).json({ error: 'Tempel isi Private Key SSH (OpenSSH/PEM) untuk autentikasi key dari browser.' });
    }
    if (authMethod === 'agent' && !process.env.SSH_AUTH_SOCK) {
      return res.status(400).json({ error: 'SSH Agent tidak tersedia di server web ini. Gunakan Password atau SSH Private Key.' });
    }

    if (sessions.size >= MAX_SESSIONS) {
      // Evict oldest session
      let oldestId: string | null = null;
      let oldestTs = Infinity;
      for (const [id, s] of sessions.entries()) {
        if (s.lastUsedAt < oldestTs) {
          oldestTs = s.lastUsedAt;
          oldestId = id;
        }
      }
      if (oldestId) {
        try {
          sessions.get(oldestId)?.conn.end();
        } catch {
          // ignore
        }
        sessions.delete(oldestId);
      }
    }

    const conn = new Client();
    let fingerprint = 'unknown';

    try {
      await new Promise<void>((resolve, reject) => {
        let done = false;
        const finish = (err?: Error) => {
          if (done) return;
          done = true;
          if (err) reject(err);
          else resolve();
        };

        conn.once('ready', () => finish());
        conn.once('error', (err: Error) => finish(err));
        conn.once('end', () => finish(new Error('Koneksi SSH ditutup oleh server.')));

        const config: Parameters<Client['connect']>[0] = {
          host: hostCheck.host,
          port,
          username,
          readyTimeout: CONNECT_TIMEOUT_MS,
          keepaliveInterval: 15_000,
          keepaliveCountMax: 3,
          hostVerifier: (hashedKey: string) => {
            if (hashedKey) {
              const rawBuf = Buffer.from(hashedKey, 'hex');
              if (rawBuf.length > 0 && /^[0-9a-f]+$/i.test(hashedKey)) {
                fingerprint = `SHA256:${rawBuf.toString('base64').replace(/=+$/, '')}`;
              } else {
                fingerprint = `SHA256:${hashedKey}`;
              }
            }
            return true;
          },
        };

        if (authMethod === 'password') {
          config.password = password;
        } else if (authMethod === 'key') {
          config.privateKey = privateKey;
          if (passphrase) config.passphrase = passphrase;
        } else if (authMethod === 'agent') {
          config.agent = process.env.SSH_AUTH_SOCK;
        }

        conn.connect(config);
      });
    } catch (err) {
      try {
        conn.end();
      } catch {
        // ignore
      }
      return res.status(502).json({
        error: formatFriendlySshError(err, hostCheck.host, port),
      });
    }

    const sessionId = crypto.randomBytes(24).toString('base64url');
    const session: SshSession = {
      id: sessionId,
      conn,
      host: hostCheck.host,
      port,
      username,
      fingerprint,
      osInfo: 'Linux',
      cpuCores: 1,
      homeDir: username === 'root' ? '/root' : `/home/${username}`,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      prevNetBytes: null,
    };

    conn.on('close', () => {
      sessions.delete(sessionId);
    });
    conn.on('error', () => {
      sessions.delete(sessionId);
    });

    sessions.set(sessionId, session);

    // Fetch real initial host info + home directory
    try {
      const infoRes = await execCommand(
        conn,
        'echo "===HOME==="; echo "$HOME"; echo "===CORES==="; nproc 2>/dev/null || echo 1; echo "===OS==="; (grep -m1 "^PRETTY_NAME=" /etc/os-release 2>/dev/null | cut -d= -f2- | tr -d \'"\' || true); uname -sr 2>/dev/null || true',
        8_000
      );
      const lines = infoRes.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
      const homeIdx = lines.indexOf('===HOME===');
      const coresIdx = lines.indexOf('===CORES===');
      const osIdx = lines.indexOf('===OS===');
      if (homeIdx !== -1 && lines[homeIdx + 1]?.startsWith('/')) {
        session.homeDir = normalizePosixPath(lines[homeIdx + 1]);
      }
      if (coresIdx !== -1) {
        session.cpuCores = Math.max(1, Number(lines[coresIdx + 1]) || 1);
      }
      if (osIdx !== -1) {
        const osParts = lines.slice(osIdx + 1);
        if (osParts.length > 0) session.osInfo = osParts.join(' · ');
      }
    } catch {
      // Non-fatal; session is already connected
    }

    return res.json({
      sessionId,
      host: session.host,
      port: session.port,
      username: session.username,
      hostFingerprint: session.fingerprint,
      osInfo: session.osInfo,
      cpuCores: session.cpuCores,
      homeDir: session.homeDir,
    });
  });

  app.post('/api/ssh/disconnect', (req, res) => {
    const rawId = req.body?.sessionId;
    if (typeof rawId === 'string' && sessions.has(rawId)) {
      const s = sessions.get(rawId)!;
      sessions.delete(rawId);
      try {
        s.conn.end();
      } catch {
        // ignore
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/ssh/metrics', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    try {
      const data = await probeMetrics(session);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/pm2/list', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const serverId = typeof req.body?.serverId === 'string' ? req.body.serverId : session.id;
    try {
      const result = await execCommand(
        session.conn,
        'export PATH="$PATH:/usr/local/bin:$HOME/.nvm/versions/node/$(ls $HOME/.nvm/versions/node 2>/dev/null | tail -n1)/bin"; command -v pm2 >/dev/null 2>&1 || { echo "__NO_PM2__"; exit 0; }; pm2 jlist 2>/dev/null',
        12_000
      );
      if (result.stdout.includes('__NO_PM2__')) {
        return res.json({ installed: false, processes: [] });
      }
      const processes = parsePm2List(result.stdout.trim(), serverId);
      res.json({ installed: true, processes });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/pm2/action', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const target = typeof req.body?.target === 'string' ? req.body.target.trim() : '';
    if (!PM2_ACTIONS.has(action)) {
      return res.status(400).json({ error: 'Aksi PM2 tidak valid.' });
    }
    if (!PM2_TARGET_RE.test(target)) {
      return res.status(400).json({ error: 'Nama proses PM2 tidak valid.' });
    }
    try {
      const cmd = `export PATH="$PATH:/usr/local/bin"; pm2 ${action} ${shellQuote(target)}`;
      const result = await execCommand(session.conn, cmd, 15_000);
      if (result.exitCode !== 0) {
        return res.status(502).json({ error: (result.stderr || result.stdout || `PM2 ${action} gagal`).trim() });
      }
      res.json({ ok: true, output: result.stdout.trim() });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/pm2/start', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const scriptPath = typeof req.body?.scriptPath === 'string' ? req.body.scriptPath.trim() : '';
    const namespace = typeof req.body?.namespace === 'string' ? req.body.namespace.trim() : 'default';
    const mode = req.body?.mode === 'cluster' ? 'cluster' : 'fork';
    const interpreter = ['node', 'python3', 'bash', 'sh'].includes(String(req.body?.interpreter))
      ? String(req.body.interpreter)
      : 'node';

    if (!PM2_TARGET_RE.test(name)) {
      return res.status(400).json({ error: 'Nama proses PM2 tidak valid.' });
    }
    if (!scriptPath) {
      return res.status(400).json({ error: 'Script path wajib diisi.' });
    }
    try {
      const cmd = `export PATH="$PATH:/usr/local/bin"; pm2 start ${shellQuote(scriptPath)} --name ${shellQuote(name)} --namespace ${shellQuote(namespace)} --interpreter ${shellQuote(interpreter)} ${mode === 'cluster' ? '-i max' : ''}`;
      const result = await execCommand(session.conn, cmd, 20_000);
      if (result.exitCode !== 0) {
        return res.status(502).json({ error: (result.stderr || result.stdout || 'Gagal menjalankan proses PM2.').trim() });
      }
      res.json({ ok: true, output: result.stdout.trim() });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/pm2/logs', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const serverId = typeof req.body?.serverId === 'string' ? req.body.serverId : session.id;
    const processName = typeof req.body?.processName === 'string' ? req.body.processName.trim() : '';
    const lines = Math.max(10, Math.min(200, Number(req.body?.lines ?? 80) || 80));

    if (processName && !PM2_TARGET_RE.test(processName)) {
      return res.status(400).json({ error: 'Nama proses tidak valid.' });
    }
    try {
      const targetArg = processName ? ` ${shellQuote(processName)}` : '';
      const cmd = `export PATH="$PATH:/usr/local/bin"; command -v pm2 >/dev/null 2>&1 || { echo "__NO_PM2__"; exit 0; }; pm2 logs --nostream --lines ${lines}${targetArg} 2>&1`;
      const result = await execCommand(session.conn, cmd, 12_000);
      if (result.stdout.includes('__NO_PM2__')) {
        return res.json({ installed: false, logs: [] });
      }
      const logs = parsePm2Logs(result.stdout, serverId);
      res.json({ installed: true, logs });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/exec', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const command = typeof req.body?.command === 'string' ? req.body.command : '';
    const cwd = typeof req.body?.cwd === 'string' && req.body.cwd.trim() ? normalizePosixPath(req.body.cwd) : session.homeDir;
    if (!command.trim()) {
      return res.json({ stdout: '', stderr: '', exitCode: 0, cwd });
    }

    // Track `cd` cleanly via sentinel line
    const marker = `__ESTEBAN_CWD_${crypto.randomBytes(6).toString('hex')}__`;
    const wrapped = `cd ${shellQuote(cwd)} 2>/dev/null || cd /; { ${command}\n}; __EC=$?; printf '\\n${marker}:%s\\n' "$(pwd)"; exit $__EC`;

    try {
      const result = await execCommand(session.conn, wrapped, 30_000);
      let stdout = result.stdout;
      let nextCwd = cwd;
      const idx = stdout.lastIndexOf(marker + ':');
      if (idx !== -1) {
        const after = stdout.slice(idx + marker.length + 1).trim();
        if (after.startsWith('/')) {
          nextCwd = normalizePosixPath(after.split('\n')[0].trim());
        }
        stdout = stdout.slice(0, idx).replace(/\n$/, '');
      }
      res.json({
        stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        cwd: nextCwd,
      });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/list', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const targetPath = normalizePosixPath(typeof req.body?.path === 'string' && req.body.path.trim() ? req.body.path : session.homeDir);

    try {
      const sftp = await getSftp(session.conn);
      const list = await new Promise<
        Array<{
          path: string;
          name: string;
          parentPath: string;
          isDir: boolean;
          sizeBytes: number;
          permissions: string;
          modifiedAt: string;
        }>
      >((resolve, reject) => {
        sftp.readdir(targetPath, (err, entries) => {
          sftp.end();
          if (err) return reject(err);
          const mapped = entries
            .filter((e) => e.filename !== '.' && e.filename !== '..')
            .map((e) => {
              const mode = e.attrs.mode ?? 0;
              const isDir = (mode & 0o170000) === 0o040000 || e.longname.startsWith('d');
              const octal = (mode & 0o777).toString(8).padStart(3, '0');
              const fullPath = normalizePosixPath(targetPath === '/' ? `/${e.filename}` : `${targetPath}/${e.filename}`);
              return {
                path: fullPath,
                name: e.filename,
                parentPath: targetPath,
                isDir,
                sizeBytes: Number(e.attrs.size ?? 0),
                permissions: octal,
                modifiedAt: new Date(((e.attrs.mtime ?? 0) || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
              };
            })
            .sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
          resolve(mapped);
        });
      });

      res.json({ path: targetPath, entries: list });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/read', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const filePath = normalizePosixPath(String(req.body?.path ?? ''));
    if (!filePath || filePath === '/') {
      return res.status(400).json({ error: 'Path file tidak valid.' });
    }

    try {
      const sftp = await getSftp(session.conn);
      const data = await new Promise<{ content: string; sizeBytes: number }>((resolve, reject) => {
        sftp.stat(filePath, (statErr, stats) => {
          if (statErr) {
            sftp.end();
            return reject(statErr);
          }
          if (stats.size > MAX_READ_BYTES) {
            sftp.end();
            return reject(new Error(`Ukuran file (${Math.round(stats.size / 1024)} KB) melebihi batas editor inline 2 MB.`));
          }
          const chunks: Buffer[] = [];
          const stream = sftp.createReadStream(filePath);
          stream.on('data', (chunk: Buffer) => chunks.push(chunk));
          stream.on('error', (err: Error) => {
            sftp.end();
            reject(err);
          });
          stream.on('end', () => {
            sftp.end();
            resolve({ content: Buffer.concat(chunks).toString('utf8'), sizeBytes: stats.size });
          });
        });
      });
      res.json({ path: filePath, content: data.content, sizeBytes: data.sizeBytes });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/write', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const filePath = normalizePosixPath(String(req.body?.path ?? ''));
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    const isBase64 = Boolean(req.body?.isBase64);
    if (!filePath || filePath === '/') {
      return res.status(400).json({ error: 'Path file tidak valid.' });
    }

    try {
      const sftp = await getSftp(session.conn);
      const buf = Buffer.from(content, isBase64 ? 'base64' : 'utf8');
      await new Promise<void>((resolve, reject) => {
        sftp.writeFile(filePath, buf, (err) => {
          sftp.end();
          if (err) reject(err);
          else resolve();
        });
      });
      res.json({ ok: true, path: filePath, sizeBytes: buf.length });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/mkdir', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const targetPath = normalizePosixPath(String(req.body?.path ?? ''));
    if (!targetPath || targetPath === '/') {
      return res.status(400).json({ error: 'Path folder tidak valid.' });
    }

    try {
      const sftp = await getSftp(session.conn);
      await sftpEnsureDir(sftp, targetPath);
      sftp.end();
      res.json({ ok: true, path: targetPath });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/delete', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const targetPath = normalizePosixPath(String(req.body?.path ?? ''));
    const isDir = Boolean(req.body?.isDir);
    if (!targetPath || targetPath === '/') {
      return res.status(400).json({ error: 'Tidak diizinkan menghapus root (/).' });
    }

    try {
      if (isDir) {
        const result = await execCommand(session.conn, `rm -rf -- ${shellQuote(targetPath)}`, 15_000);
        if (result.exitCode !== 0) {
          return res.status(502).json({ error: (result.stderr || 'Gagal menghapus folder.').trim() });
        }
      } else {
        const sftp = await getSftp(session.conn);
        await new Promise<void>((resolve, reject) => {
          sftp.unlink(targetPath, (err) => {
            sftp.end();
            if (err) reject(err);
            else resolve();
          });
        });
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/rename', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const fromPath = normalizePosixPath(String(req.body?.fromPath ?? ''));
    const toPath = normalizePosixPath(String(req.body?.toPath ?? ''));
    if (!fromPath || fromPath === '/' || !toPath || toPath === '/') {
      return res.status(400).json({ error: 'Path rename tidak valid.' });
    }

    try {
      const sftp = await getSftp(session.conn);
      await new Promise<void>((resolve, reject) => {
        sftp.rename(fromPath, toPath, (err) => {
          sftp.end();
          if (err) reject(err);
          else resolve();
        });
      });
      res.json({ ok: true, path: toPath });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/chmod', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const targetPath = normalizePosixPath(String(req.body?.path ?? ''));
    const modeStr = String(req.body?.mode ?? '').trim();
    if (!targetPath || targetPath === '/') {
      return res.status(400).json({ error: 'Path tidak valid.' });
    }
    if (!OCTAL_RE.test(modeStr)) {
      return res.status(400).json({ error: 'Gunakan mode oktal 3–4 digit (contoh: 644, 755).' });
    }

    try {
      const sftp = await getSftp(session.conn);
      await new Promise<void>((resolve, reject) => {
        sftp.chmod(targetPath, parseInt(modeStr, 8), (err) => {
          sftp.end();
          if (err) reject(err);
          else resolve();
        });
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  app.post('/api/ssh/sftp/upload-batch', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const targetDir = normalizePosixPath(String(req.body?.targetDir ?? session.homeDir));
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ error: 'Tidak ada file untuk di-upload.' });
    }

    try {
      const sftp = await getSftp(session.conn);
      let uploaded = 0;
      const createdDirs = new Set<string>();

      await sftpEnsureDir(sftp, targetDir);

      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as { relativePath?: unknown; content?: unknown; isBase64?: unknown };
        const cleanRel = String(item.relativePath ?? '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleanRel || cleanRel.split('/').includes('..')) continue;
        const fullPath = normalizePosixPath(`${targetDir}/${cleanRel}`);
        const parentDir = normalizePosixPath(fullPath.split('/').slice(0, -1).join('/') || '/');
        if (!createdDirs.has(parentDir)) {
          await sftpEnsureDir(sftp, parentDir);
          createdDirs.add(parentDir);
        }
        const buf = Buffer.from(String(item.content ?? ''), item.isBase64 ? 'base64' : 'utf8');
        await new Promise<void>((resolve, reject) => {
          sftp.writeFile(fullPath, buf, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });
        uploaded++;
      }

      sftp.end();
      res.json({ ok: true, uploaded, targetDir });
    } catch (err) {
      res.status(502).json({ error: sanitizeErrorMessage(err) });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`EstebanZX server listening on http://${HOST}:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EstebanZX server:', err);
  process.exit(1);
});
