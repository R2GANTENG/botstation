use crate::database::AuditLogEntry;
use crate::pm2::{
    control_process, fetch_logs, list_processes, start_process, Pm2Action, Pm2Process,
};
use crate::AppState;
use chrono::Utc;
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub fn list_pm2_processes(
    state: State<'_, AppState>,
    server_id: String,
) -> Result<Vec<Pm2Process>, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    list_processes(&state.ssh, &server)
}

#[tauri::command]
pub fn control_pm2_process(
    state: State<'_, AppState>,
    server_id: String,
    process_name: String,
    action: Pm2Action,
    confirmed: bool,
) -> Result<String, String> {
    if matches!(action, Pm2Action::Delete) && !confirmed {
        return Err("Explicit confirmation is required before deleting a PM2 process.".into());
    }
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    let output = control_process(&state.ssh, &server, &process_name, action.clone())?;
    let _ = state.db.record_audit(&AuditLogEntry {
        id: Uuid::new_v4().to_string(),
        timestamp: Utc::now().to_rfc3339(),
        server_id: Some(server_id),
        action: format!("pm2.{action:?}").to_lowercase(),
        target: process_name,
        outcome: "ok".into(),
    });
    Ok(output)
}

#[tauri::command]
pub fn start_pm2_process(
    state: State<'_, AppState>,
    server_id: String,
    name: String,
    script_path: String,
    namespace: String,
    mode: String,
    interpreter: String,
) -> Result<String, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    start_process(
        &state.ssh,
        &server,
        &name,
        &script_path,
        &namespace,
        &mode,
        &interpreter,
    )
}

#[tauri::command]
pub fn fetch_pm2_logs(
    state: State<'_, AppState>,
    server_id: String,
    process_name: String,
    lines: u32,
) -> Result<String, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    fetch_logs(&state.ssh, &server, &process_name, lines)
}
