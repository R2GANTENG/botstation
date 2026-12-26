use crate::notifications::show_desktop_toast;

#[tauri::command]
pub fn send_test_notification(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    show_desktop_toast(&app, &title, &body)
}
