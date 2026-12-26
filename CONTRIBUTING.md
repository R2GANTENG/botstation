# Contributing to BotStation

Thank you for helping improve BotStation.

## Workflow

1. Fork the repository and create a branch from `main`.
2. Keep changes focused and modular — separate UI (`src/`), IPC commands (`src-tauri/src/commands/`), SSH/SFTP transport, SQLite queries, and security validation.
3. Never commit private SSH keys, real server IPs, bot tokens, `.env` files, or local SQLite databases.
4. Run validation before opening a pull request:
   - `npm run lint`
   - `npm run build`
   - `cargo test --manifest-path src-tauri/Cargo.toml`
   - `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings`
5. Ensure all destructive actions (server deletion, PM2 delete, remote file deletion, config reset) require explicit user confirmation.

## Pull Request Checklist

- Typed request/response interfaces match on both TypeScript and Rust sides.
- All SQL queries are parameterized.
- All shell arguments are single-quoted or validated.
- No sensitive data appears in logs or error messages.
