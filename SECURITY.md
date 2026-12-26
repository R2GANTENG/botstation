# Security Policy

## Reporting a Vulnerability

Please do **not** open a public issue for security vulnerabilities. Report suspected vulnerabilities privately through GitHub Security Advisories on this repository with:

- Affected version and component (frontend, Tauri IPC, SSH/SFTP, SQLite, keyring)
- Steps to reproduce or proof of concept
- Potential impact

## Security Principles

- **OS Credential Storage**: SSH passwords, key passphrases, and Telegram bot tokens are stored in Windows Credential Manager (or platform keyring) rather than plaintext SQLite columns or browser storage.
- **Strict Host Key Verification**: SHA-256 SSH host key fingerprints are computed on handshake and compared against pinned values.
- **Least-Privilege Defaults**: Users are cautioned when configuring `root` accounts and encouraged to use dedicated deploy users with SSH keys.
- **Input & Path Safety**: Remote paths are normalized and confined inside their base directory; SQL queries use bound parameters; shell arguments are strictly single-quoted; HTTP probes block cloud metadata endpoints.
- **Explicit Destructive Confirmations**: Destructive operations cannot execute without explicit user confirmation enforced in both UI and Rust command handlers.
