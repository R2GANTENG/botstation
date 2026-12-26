use crate::database::ServerRecord;
use crate::security::shell_quote;
use crate::ssh::SshManager;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalExecResult {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
    pub cwd: String,
}

pub struct TerminalManager {
    history: Mutex<HashMap<String, Vec<String>>>,
}

fn extract_terminal_cwd(stdout: &mut String, marker: &str, fallback: &str) -> String {
    let Some(marker_index) = stdout.rfind(marker) else {
        return fallback.to_string();
    };
    let marker_tail = &stdout[marker_index + marker.len()..];
    let cwd = marker_tail
        .strip_prefix(':')
        .and_then(|tail| tail.lines().next())
        .filter(|path| path.starts_with('/'))
        .map(str::trim)
        .unwrap_or(fallback)
        .to_string();
    stdout.truncate(marker_index);
    if stdout.ends_with('\n') {
        stdout.pop();
    }
    cwd
}

impl Default for TerminalManager {
    fn default() -> Self {
        Self::new()
    }
}

impl TerminalManager {
    pub fn new() -> Self {
        Self {
            history: Mutex::new(HashMap::new()),
        }
    }

    pub fn execute(
        &self,
        ssh: &SshManager,
        server: &ServerRecord,
        session_id: &str,
        command: &str,
        cwd: &str,
    ) -> Result<TerminalExecResult, String> {
        let trimmed = command.trim();
        if trimmed.is_empty() {
            return Ok(TerminalExecResult {
                stdout: String::new(),
                stderr: String::new(),
                exit_code: 0,
                cwd: cwd.to_string(),
            });
        }
        {
            let mut map = self.history.lock().expect("terminal mutex poisoned");
            let buf = map.entry(session_id.to_string()).or_default();
            if buf.len() >= 200 {
                buf.remove(0);
            }
            buf.push(trimmed.to_string());
        }
        let default_cwd = if server.username == "root" {
            "/root".to_string()
        } else {
            format!("/home/{}", server.username)
        };
        let cwd = if cwd.trim().is_empty() {
            default_cwd.as_str()
        } else {
            cwd
        };
        let marker = format!("__BOTSTATION_CWD_{}__", Uuid::new_v4().simple());
        let wrapped = format!(
            "cd -- {} 2>/dev/null || cd /; {{\n{}\n}}; __botstation_status=$?; printf '\\n{}:%s\\n' \"$(pwd)\"; exit $__botstation_status",
            shell_quote(cwd),
            trimmed,
            marker
        );
        let (mut stdout, stderr, exit_code) =
            ssh.exec(server, &wrapped).map_err(|e| e.to_string())?;
        let next_cwd = extract_terminal_cwd(&mut stdout, &marker, cwd);
        Ok(TerminalExecResult {
            stdout,
            stderr,
            exit_code,
            cwd: next_cwd,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::extract_terminal_cwd;

    #[test]
    fn extracts_cwd_without_showing_the_marker() {
        let mut stdout = "output\n__marker__:/var/www\n".to_string();
        let cwd = extract_terminal_cwd(&mut stdout, "__marker__", "/");
        assert_eq!(cwd, "/var/www");
        assert_eq!(stdout, "output");
    }

    #[test]
    fn keeps_fallback_cwd_when_marker_is_missing_or_invalid() {
        let mut missing = "output".to_string();
        assert_eq!(
            extract_terminal_cwd(&mut missing, "__marker__", "/home/user"),
            "/home/user"
        );

        let mut invalid = "__marker__:not-absolute\n".to_string();
        assert_eq!(
            extract_terminal_cwd(&mut invalid, "__marker__", "/home/user"),
            "/home/user"
        );
    }
}
