use crate::terminal::TerminalExecResult;
use crate::AppState;
use tauri::State;

#[tauri::command]
pub fn run_terminal_command(
    state: State<'_, AppState>,
    server_id: String,
    session_id: String,
    command: String,
    cwd: Option<String>,
) -> Result<TerminalExecResult, String> {
    let server = state
        .db
        .list_servers()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|s| s.id == server_id)
        .ok_or_else(|| "Server not found".to_string())?;
    state.terminals.execute(
        &state.ssh,
        &server,
        &session_id,
        &command,
        cwd.as_deref().unwrap_or_default(),
    )
}
