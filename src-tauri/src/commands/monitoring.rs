use crate::monitoring::{collect_snapshot, VpsMetrics};
use crate::AppState;
use tauri::State;

#[tauri::command]
pub fn fetch_vps_metrics(state: State<'_, AppState>, server_id: String) -> Result<VpsMetrics, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    collect_snapshot(&state.ssh, &server)
}
