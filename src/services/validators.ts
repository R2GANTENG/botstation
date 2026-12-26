const HOST_RE = /^[a-zA-Z0-9._:-]{1,253}$/;
const USER_RE = /^[a-zA-Z0-9._-]{1,64}$/;
const OCTAL_RE = /^[0-7]{3,4}$/;
const PROCESS_NAME_RE = /^[a-zA-Z0-9._:/-]{1,128}$/;

export function validateHost(host: string): string | null {
  const v = host.trim();
  if (!v) return 'Host or IP address is required.';
  if (!HOST_RE.test(v)) return 'Enter a valid hostname or IP address.';
  return null;
}

export function validatePort(port: number): string | null {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return 'Port must be an integer between 1 and 65535.';
  }
  return null;
}

export function validateUsername(username: string): string | null {
  const v = username.trim();
  if (!USER_RE.test(v)) return 'Username may only contain letters, numbers, dots, underscores, and hyphens.';
  return null;
}

export function validateProcessName(name: string): string | null {
  const v = name.trim();
  if (!PROCESS_NAME_RE.test(v)) return 'Process name contains unsupported characters.';
  return null;
}

export function validateOctalPermissions(mode: string): string | null {
  if (!OCTAL_RE.test(mode.trim())) return 'Use a 3-digit octal mode such as 644 or 755.';
  return null;
}

export function validateMonitorUrl(raw: string, allowPrivate: boolean): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return 'Enter a valid http:// or https:// URL.';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Only HTTP and HTTPS protocols are permitted.';
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    return 'Cloud metadata endpoints are blocked for security.';
  }
  if (!allowPrivate && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
    return 'Loopback addresses are blocked unless enabled in Settings.';
  }
  return null;
}

export function normalizePosixPath(path: string): string {
  const segments = path.split('/');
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

export function redactPotentialSecrets(text: string): string {
  return text
    .replace(/\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g, '[REDACTED_BOT_TOKEN]')
    .replace(/(password|passphrase|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
}
