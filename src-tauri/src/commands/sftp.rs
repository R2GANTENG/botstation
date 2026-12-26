use crate::sftp::{
    chmod_entry, create_dir, delete_entry, list_dir, read_file, rename_entry, write_file,
    write_file_bytes, SftpEntry,
};
use crate::AppState;
use base64::Engine;
use serde::Deserialize;
use tauri::State;

fn default_base_dir() -> String {
    "/".into()
}

fn resolve_server(
    state: &State<'_, AppState>,
    server_id: &str,
) -> Result<crate::database::ServerRecord, String> {
    state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())
}

#[tauri::command]
pub fn list_sftp_dir(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    target_path: String,
) -> Result<Vec<SftpEntry>, String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    list_dir(&state.ssh, &server, &base_dir, &target_path)
}

#[tauri::command]
pub fn read_sftp_file(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    target_path: String,
) -> Result<String, String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    read_file(&state.ssh, &server, &base_dir, &target_path)
}

#[tauri::command]
pub fn write_sftp_file(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    target_path: String,
    contents: String,
    is_base64: Option<bool>,
) -> Result<(), String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    if is_base64.unwrap_or(false) {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(contents)
            .map_err(|e| format!("Invalid base64 file content: {e}"))?;
        write_file_bytes(&state.ssh, &server, &base_dir, &target_path, &bytes)
    } else {
        write_file(&state.ssh, &server, &base_dir, &target_path, &contents)
    }
}

#[tauri::command]
pub fn make_sftp_dir(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    target_path: String,
) -> Result<(), String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    create_dir(&state.ssh, &server, &base_dir, &target_path)
}

#[tauri::command]
pub fn delete_sftp_entry(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    target_path: String,
    is_dir: bool,
    confirmed: bool,
) -> Result<(), String> {
    if !confirmed {
        return Err("Explicit confirmation is required before deleting remote files.".into());
    }
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    delete_entry(&state.ssh, &server, &base_dir, &target_path, is_dir)
}

#[tauri::command]
pub fn chmod_sftp_entry(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    target_path: String,
    octal_mode: String,
) -> Result<(), String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    chmod_entry(&state.ssh, &server, &base_dir, &target_path, &octal_mode)
}

#[tauri::command]
pub fn rename_sftp_entry(
    state: State<'_, AppState>,
    server_id: String,
    base_dir: Option<String>,
    from_path: String,
    to_path: String,
) -> Result<(), String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = base_dir.unwrap_or_else(default_base_dir);
    rename_entry(&state.ssh, &server, &base_dir, &from_path, &to_path)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpUploadItem {
    relative_path: String,
    content: String,
    is_base64: Option<bool>,
}

#[tauri::command]
pub fn upload_sftp_batch(
    state: State<'_, AppState>,
    server_id: String,
    target_dir: String,
    items: Vec<SftpUploadItem>,
) -> Result<u32, String> {
    let server = resolve_server(&state, &server_id)?;
    let base_dir = default_base_dir();
    for item in &items {
        let target_path = format!(
            "{}/{}",
            target_dir.trim_end_matches('/'),
            item.relative_path
        );
        let bytes = if item.is_base64.unwrap_or(false) {
            base64::engine::general_purpose::STANDARD
                .decode(&item.content)
                .map_err(|e| format!("Invalid base64 file content: {e}"))?
        } else {
            item.content.as_bytes().to_vec()
        };
        write_file_bytes(&state.ssh, &server, &base_dir, &target_path, &bytes)?;
    }
    Ok(items.len() as u32)
}
