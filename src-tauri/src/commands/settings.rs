use crate::AppState;
use serde_json::Value;
use tauri::State;

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Value, String> {
    let raw = state
        .db
        .get_setting("app_settings")
        .map_err(|e| e.to_string())?
        .unwrap_or_else(|| "{}".into());
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Value) -> Result<(), String> {
    let serialized = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
    state
        .db
        .set_setting("app_settings", &serialized)
        .map_err(|e| e.to_string())
}
