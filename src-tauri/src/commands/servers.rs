use crate::database::{AuditLogEntry, ServerRecord};
use crate::security::{
    delete_secret, store_secret, validate_host, validate_port, validate_username,
};
use crate::ssh::EphemeralCredentials;
use crate::AppState;
use chrono::Utc;
use serde::Serialize;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConnectionInfo {
    pub session_id: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub host_fingerprint: String,
    pub os_info: String,
    pub cpu_cores: u32,
    pub home_dir: String,
}

#[tauri::command]
pub fn connect_server(
    state: State<'_, AppState>,
    mut server: ServerRecord,
    password: Option<String>,
    private_key: Option<String>,
    passphrase: Option<String>,
    persist_secret: bool,
) -> Result<ServerConnectionInfo, String> {
    validate_host(&server.host).map_err(|e| e.to_string())?;
    validate_port(server.port).map_err(|e| e.to_string())?;
    validate_username(&server.username).map_err(|e| e.to_string())?;
    if server.id.trim().is_empty() {
        return Err("Server ID cannot be empty".into());
    }
    if server.host_fingerprint.as_deref() == Some("Belum diverifikasi") {
        server.host_fingerprint = None;
    }

    state.db.upsert_server(&server).map_err(|e| e.to_string())?;
    state.ssh.set_ephemeral_credentials(
        &server.id,
        EphemeralCredentials {
            password: password.clone(),
            private_key: private_key.clone(),
            passphrase: passphrase.clone(),
        },
    );

    let (_, fingerprint) = match state.ssh.connect(&server) {
        Ok(connection) => connection,
        Err(err) => {
            state.ssh.clear_ephemeral_credentials(&server.id);
            return Err(err.to_string());
        }
    };
    if persist_secret {
        match server.auth_method.as_str() {
            "password" => {
                if let Some(secret) = password.as_deref() {
                    store_secret(&format!("server:{}:password", server.id), secret)
                        .map_err(|e| e.to_string())?;
                }
            }
            "key" => {
                if let Some(secret) = passphrase.as_deref() {
                    store_secret(&format!("server:{}:passphrase", server.id), secret)
                        .map_err(|e| e.to_string())?;
                }
            }
            _ => {}
        }
    }
    let default_home = if server.username == "root" {
        "/root".to_string()
    } else {
        format!("/home/{}", server.username)
    };
    let mut home_dir = default_home;
    let mut cpu_cores = 1;
    let mut os_info = "Linux".to_string();
    if let Ok((stdout, _, _)) = state.ssh.exec(
        &server,
        "printf '%s\\n' '===HOME===' \"$HOME\" '===CORES===' \"$(nproc 2>/dev/null || echo 1)\" '===OS===' \"$(grep -m1 '^PRETTY_NAME=' /etc/os-release 2>/dev/null | cut -d= -f2- | tr -d '\\\"')\" \"$(uname -sr 2>/dev/null || true)\"",
    ) {
        let lines: Vec<&str> = stdout.lines().map(str::trim).filter(|s| !s.is_empty()).collect();
        if let Some(index) = lines.iter().position(|line| *line == "===HOME===") {
            if let Some(value) = lines.get(index + 1).filter(|value| value.starts_with('/')) {
                home_dir = (*value).to_string();
            }
        }
        if let Some(index) = lines.iter().position(|line| *line == "===CORES===") {
            cpu_cores = lines
                .get(index + 1)
                .and_then(|value| value.parse::<u32>().ok())
                .filter(|value| *value > 0)
                .unwrap_or(1);
        }
        if let Some(index) = lines.iter().position(|line| *line == "===OS===") {
            let parts: Vec<&str> = lines.iter().skip(index + 1).copied().collect();
            if !parts.is_empty() {
                os_info = parts.join(" · ");
            }
        }
    }

    server.host_fingerprint = Some(fingerprint.clone());
    server.last_connected_at = Some(Utc::now().to_rfc3339());
    state.db.upsert_server(&server).map_err(|e| e.to_string())?;
    let _ = state.db.record_audit(&AuditLogEntry {
        id: Uuid::new_v4().to_string(),
        timestamp: Utc::now().to_rfc3339(),
        server_id: Some(server.id.clone()),
        action: "ssh.connect".into(),
        target: server.name.clone(),
        outcome: "ok".into(),
    });

    Ok(ServerConnectionInfo {
        session_id: server.id,
        host: server.host,
        port: server.port,
        username: server.username,
        host_fingerprint: fingerprint,
        os_info,
        cpu_cores,
        home_dir,
    })
}

#[tauri::command]
pub fn disconnect_server(state: State<'_, AppState>, server_id: String) -> Result<(), String> {
    state.ssh.clear_ephemeral_credentials(&server_id);
    Ok(())
}

#[tauri::command]
pub fn clear_server_secret(server_id: String) -> Result<(), String> {
    delete_secret(&format!("server:{server_id}:password")).map_err(|e| e.to_string())?;
    delete_secret(&format!("server:{server_id}:passphrase")).map_err(|e| e.to_string())?;
    delete_secret(&format!("server:{server_id}:private_key")).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_servers(state: State<'_, AppState>) -> Result<Vec<ServerRecord>, String> {
    state.db.list_servers().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_server(
    state: State<'_, AppState>,
    mut server: ServerRecord,
    secret_value: Option<String>,
) -> Result<ServerRecord, String> {
    validate_host(&server.host).map_err(|e| e.to_string())?;
    validate_port(server.port).map_err(|e| e.to_string())?;
    validate_username(&server.username).map_err(|e| e.to_string())?;

    if server.id.trim().is_empty() {
        server.id = Uuid::new_v4().to_string();
        server.created_at = Utc::now().to_rfc3339();
    }

    if let Some(secret) = secret_value.filter(|s| !s.is_empty()) {
        let key_suffix = if server.auth_method == "key" {
            "passphrase"
        } else {
            "password"
        };
        store_secret(&format!("server:{}:{key_suffix}", server.id), &secret)
            .map_err(|e| e.to_string())?;
    }

    state.db.upsert_server(&server).map_err(|e| e.to_string())?;
    let _ = state.db.record_audit(&AuditLogEntry {
        id: Uuid::new_v4().to_string(),
        timestamp: Utc::now().to_rfc3339(),
        server_id: Some(server.id.clone()),
        action: "server.save".into(),
        target: server.name.clone(),
        outcome: "ok".into(),
    });
    Ok(server)
}

#[tauri::command]
pub fn delete_server(
    state: State<'_, AppState>,
    server_id: String,
    confirmed: bool,
) -> Result<(), String> {
    if !confirmed {
        return Err("Explicit user confirmation is required to delete a server profile.".into());
    }
    state.ssh.clear_ephemeral_credentials(&server_id);
    let _ = delete_secret(&format!("server:{server_id}:password"));
    let _ = delete_secret(&format!("server:{server_id}:passphrase"));
    let _ = delete_secret(&format!("server:{server_id}:private_key"));
    state
        .db
        .delete_server(&server_id)
        .map_err(|e| e.to_string())?;
    let _ = state.db.record_audit(&AuditLogEntry {
        id: Uuid::new_v4().to_string(),
        timestamp: Utc::now().to_rfc3339(),
        server_id: None,
        action: "server.delete".into(),
        target: server_id,
        outcome: "ok".into(),
    });
    Ok(())
}

#[tauri::command]
pub fn test_server_connection(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<String, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server profile not found".to_string())?;

    let (_, fingerprint) = state.ssh.connect(&server).map_err(|e| e.to_string())?;
    Ok(fingerprint)
}
