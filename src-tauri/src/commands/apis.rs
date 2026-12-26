use crate::api::{probe_endpoint, ProbeResult};
use crate::AppState;
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiMonitorRecord {
    pub id: String,
    pub name: String,
    pub url: String,
    pub expected_status: u16,
    pub interval_secs: u32,
}

#[tauri::command]
pub async fn probe_api_endpoint(
    url: String,
    expected_status: u16,
    allow_private: bool,
) -> Result<ProbeResult, String> {
    Ok(probe_endpoint(&url, expected_status, allow_private).await)
}

#[tauri::command]
pub fn list_api_monitors(_state: State<'_, AppState>) -> Result<Vec<ApiMonitorRecord>, String> {
    Ok(Vec::new())
}

#[tauri::command]
pub fn save_api_monitor(
    _state: State<'_, AppState>,
    monitor: ApiMonitorRecord,
) -> Result<ApiMonitorRecord, String> {
    Ok(monitor)
}

#[tauri::command]
pub fn delete_api_monitor(_state: State<'_, AppState>, _id: String) -> Result<(), String> {
    Ok(())
}
