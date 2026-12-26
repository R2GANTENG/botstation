use crate::security::load_secret;
use serde_json::json;
use tauri_plugin_notification::NotificationExt;

pub fn show_desktop_toast(app: &tauri::AppHandle, title: &str, body: &str) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

/// Sends a formatted alert message via a user-configured Telegram bot token kept in OS Keyring.
pub async fn send_telegram_alert(bot_id: &str, chat_id: &str, message: &str) -> Result<(), String> {
    let token = load_secret(&format!("bot:{bot_id}:token")).map_err(|e| e.to_string())?;
    let endpoint = format!("https://api.telegram.org/bot{token}/sendMessage");
    let client = reqwest::Client::new();
    let resp = client
        .post(&endpoint)
        .json(&json!({
            "chat_id": chat_id,
            "text": message
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Telegram API returned HTTP {}", resp.status()));
    }
    Ok(())
}
