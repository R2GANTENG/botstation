use crate::database::AuditLogEntry;
use crate::AppState;
use tauri::State;

#[tauri::command]
pub fn list_audit_logs(state: State<'_, AppState>, limit: Option<usize>) -> Result<Vec<AuditLogEntry>, String> {
    state
        .db
        .list_audit_logs(limit.unwrap_or(100).clamp(1, 500))
        .map_err(|e| e.to_string())
}
