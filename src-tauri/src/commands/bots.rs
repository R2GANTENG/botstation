use crate::security::{delete_secret, store_secret};
use crate::AppState;
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BotRecord {
    pub id: String,
    pub name: String,
    pub handle: String,
    pub server_id: String,
    pub pm2_process: String,
    pub mode: String,
}

#[tauri::command]
pub fn list_bots(_state: State<'_, AppState>) -> Result<Vec<BotRecord>, String> {
    Ok(Vec::new())
}

#[tauri::command]
pub fn save_bot(
    _state: State<'_, AppState>,
    mut bot: BotRecord,
    token: Option<String>,
) -> Result<BotRecord, String> {
    if bot.id.trim().is_empty() {
        bot.id = Uuid::new_v4().to_string();
    }
    if let Some(tok) = token.filter(|t| !t.trim().is_empty()) {
        store_secret(&format!("bot:{}:token", bot.id), tok.trim()).map_err(|e| e.to_string())?;
    }
    Ok(bot)
}

#[tauri::command]
pub fn delete_bot(_state: State<'_, AppState>, bot_id: String) -> Result<(), String> {
    let _ = delete_secret(&format!("bot:{bot_id}:token"));
    Ok(())
}
