use crate::database::AuditLogEntry;
use crate::deployment::{execute_deploy, DeploymentOutcome, DeploymentRequest};
use crate::AppState;
use chrono::Utc;
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub fn run_deployment(
    state: State<'_, AppState>,
    req: DeploymentRequest,
) -> Result<DeploymentOutcome, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == req.server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    let outcome = execute_deploy(&state.ssh, &server, &req)?;
    let _ = state.db.record_audit(&AuditLogEntry {
        id: Uuid::new_v4().to_string(),
        timestamp: Utc::now().to_rfc3339(),
        server_id: Some(req.server_id),
        action: "deployment.run".into(),
        target: req.pm2_process,
        outcome: if outcome.success { "ok".into() } else { "failed".into() },
    });
    Ok(outcome)
}

#[tauri::command]
pub fn list_deployments(_state: State<'_, AppState>) -> Result<Vec<serde_json::Value>, String> {
    Ok(Vec::new())
}
