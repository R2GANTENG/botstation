use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerRecord {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_method: String,
    pub key_path: Option<String>,
    pub region: String,
    pub tags: Vec<String>,
    pub host_fingerprint: Option<String>,
    pub last_connected_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLogEntry {
    pub id: String,
    pub timestamp: String,
    pub server_id: Option<String>,
    pub action: String,
    pub target: String,
    pub outcome: String,
}

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> rusqlite::Result<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS servers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                host TEXT NOT NULL,
                port INTEGER NOT NULL CHECK(port BETWEEN 1 AND 65535),
                username TEXT NOT NULL,
                auth_method TEXT NOT NULL,
                key_path TEXT,
                region TEXT NOT NULL DEFAULT 'Unknown',
                tags_json TEXT NOT NULL DEFAULT '[]',
                host_fingerprint TEXT,
                last_connected_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                server_id TEXT,
                action TEXT NOT NULL,
                target TEXT NOT NULL,
                outcome TEXT NOT NULL,
                FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS bots (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                handle TEXT NOT NULL,
                server_id TEXT NOT NULL,
                pm2_process TEXT NOT NULL,
                mode TEXT NOT NULL,
                webhook_url TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS api_monitors (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                url TEXT NOT NULL,
                method TEXT NOT NULL DEFAULT 'GET',
                expected_status INTEGER NOT NULL DEFAULT 200,
                interval_secs INTEGER NOT NULL DEFAULT 60,
                server_id TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS deployments (
                id TEXT PRIMARY KEY,
                server_id TEXT NOT NULL,
                app_name TEXT NOT NULL,
                branch TEXT NOT NULL,
                commit_sha TEXT,
                status TEXT NOT NULL,
                started_at TEXT NOT NULL,
                finished_at TEXT,
                FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );",
        )?;
        Ok(())
    }

    pub fn list_servers(&self) -> rusqlite::Result<Vec<ServerRecord>> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, host, port, username, auth_method, key_path, region, tags_json,
                    host_fingerprint, last_connected_at, created_at
             FROM servers ORDER BY name ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let tags_json: String = row.get(8)?;
            let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
            Ok(ServerRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                host: row.get(2)?,
                port: row.get::<_, u32>(3)? as u16,
                username: row.get(4)?,
                auth_method: row.get(5)?,
                key_path: row.get(6)?,
                region: row.get(7)?,
                tags,
                host_fingerprint: row.get(9)?,
                last_connected_at: row.get(10)?,
                created_at: row.get(11)?,
            })
        })?;
        rows.collect()
    }

    pub fn upsert_server(&self, s: &ServerRecord) -> rusqlite::Result<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let tags_json = serde_json::to_string(&s.tags).unwrap_or_else(|_| "[]".into());
        conn.execute(
            "INSERT INTO servers (id, name, host, port, username, auth_method, key_path, region,
                                  tags_json, host_fingerprint, last_connected_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               host = excluded.host,
               port = excluded.port,
               username = excluded.username,
               auth_method = excluded.auth_method,
               key_path = excluded.key_path,
               region = excluded.region,
               tags_json = excluded.tags_json,
               host_fingerprint = excluded.host_fingerprint,
               last_connected_at = excluded.last_connected_at",
            params![
                s.id,
                s.name,
                s.host,
                s.port as u32,
                s.username,
                s.auth_method,
                s.key_path,
                s.region,
                tags_json,
                s.host_fingerprint,
                s.last_connected_at,
                s.created_at
            ],
        )?;
        Ok(())
    }

    pub fn delete_server(&self, id: &str) -> rusqlite::Result<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        conn.execute("DELETE FROM servers WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn record_audit(&self, entry: &AuditLogEntry) -> rusqlite::Result<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        conn.execute(
            "INSERT INTO audit_logs (id, timestamp, server_id, action, target, outcome)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                entry.id,
                entry.timestamp,
                entry.server_id,
                entry.action,
                entry.target,
                entry.outcome
            ],
        )?;
        Ok(())
    }

    pub fn list_audit_logs(&self, limit: usize) -> rusqlite::Result<Vec<AuditLogEntry>> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, timestamp, server_id, action, target, outcome
             FROM audit_logs ORDER BY timestamp DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |row| {
            Ok(AuditLogEntry {
                id: row.get(0)?,
                timestamp: row.get(1)?,
                server_id: row.get(2)?,
                action: row.get(3)?,
                target: row.get(4)?,
                outcome: row.get(5)?,
            })
        })?;
        rows.collect()
    }

    pub fn get_setting(&self, key: &str) -> rusqlite::Result<Option<String>> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let mut stmt = conn.prepare("SELECT value_json FROM app_settings WHERE key = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            Ok(Some(row.get(0)?))
        } else {
            Ok(None)
        }
    }

    pub fn set_setting(&self, key: &str, value_json: &str) -> rusqlite::Result<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        conn.execute(
            "INSERT INTO app_settings (key, value_json) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
            params![key, value_json],
        )?;
        Ok(())
    }
}
