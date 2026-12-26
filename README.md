# EstebanZX
*software by R2 DEVELOPER*

Lightweight desktop VPS, SSH, PM2, Telegram bot, API monitoring, SFTP, and deployment management built with **Rust**, **Tauri 2**, **SQLite**, and **React**.

> Primary platform: Windows 10/11 (NSIS & MSI installers via Tauri 2). The frontend workspace also runs standalone in any modern browser for previewing and UI testing.

## Architecture

- **`src-tauri/src/`** — Modular Rust backend:
  - `commands/` — Typed Tauri IPC command handlers (`servers`, `monitoring`, `pm2`, `terminal`, `sftp`, `deployments`, `apis`, `bots`, `notifications`, `settings`, `security`)
  - `ssh/` — SSH2 transport with SHA-256 host key pinning and keep-alive
  - `pm2/` — `pm2 jlist` parser and safely quoted lifecycle actions (`start`, `stop`, `restart`, `reload`, `delete`)
  - `monitoring/` — Single-shot Linux telemetry snapshot (`/proc/loadavg`, `/proc/uptime`, `free`, `df`, `uname`)
  - `terminal/` — Bounded-history command execution manager
  - `sftp/` — SFTP directory browsing, text editing, permissions, and path confinement
  - `deployment/` — Quoted Git fetch/checkout/pull + build + PM2 reload runner
  - `api/` — HTTP/HTTPS health prober with SSRF protections
  - `database/` — Bundled SQLite (`rusqlite`) with WAL mode, foreign keys, and parameterized queries
  - `security/` — OS keyring (`keyring`), hostname/port/user/path validators, POSIX shell quoting
  - `notifications/` — Native OS toast notifications and Telegram alert dispatcher
  - `logging/` — `tracing` initialization with automatic credential redaction
- **`src/`** — Modular React 19 + TypeScript + Tailwind v4 frontend (`components/`, `pages/`, `layouts/`, `hooks/`, `services/`, `types/`, `stores/`, `styles/`).

## Prerequisites (Windows 10/11)

1. [Node.js 20+](https://nodejs.org/)
2. [Rust toolchain](https://rustup.rs/) (`rustup default stable`)
3. Visual Studio Build Tools with **Desktop development with C++**
4. Microsoft Edge WebView2 Runtime (pre-installed on Windows 11)

## Dependency Installation

```bash
npm install
npm install --save-dev @tauri-apps/cli@^2
cargo fetch --manifest-path src-tauri/Cargo.toml
```

## Development

Run the standalone web UI workspace:

```bash
npm run dev
```

Run the full Tauri 2 desktop application (Windows):

```bash
npm run tauri:dev
```

## Testing

```bash
# Type-check frontend
npm run lint

# Run Rust unit tests (path confinement, shell quoting, SSRF guard, secret redaction)
cargo test --manifest-path src-tauri/Cargo.toml
```

## Production Windows Build

```bash
npm run build
npm run tauri:build
```

Installers are emitted to:

- `src-tauri/target/release/bundle/nsis/BotStation_0.1.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/BotStation_0.1.0_x64_en-US.msi`

## Publishing to GitHub

1. Confirm `.env`, `*.pem`, `*.key`, `*.db`, and real server addresses are absent (`git status`).
2. Initialize and push:
   ```bash
   git init
   git add .
   git commit -m "Initial BotStation Tauri 2 release"
   git branch -M main
   git remote add origin https://github.com/<your-org>/botstation.git
   git push -u origin main
   ```
3. Push a version tag (e.g., `git tag v0.1.0 && git push origin v0.1.0`) to trigger the automated Windows build workflow in `.github/workflows/build.yml`.

## Security Notice

BotStation never commits secrets, private keys, or production server addresses. Passwords, key passphrases, and Telegram bot tokens are designed to live exclusively in the OS credential vault (Windows Credential Manager). Always prefer SSH keys and least-privilege non-root accounts on managed servers.

## License

MIT — see [LICENSE](./LICENSE).
