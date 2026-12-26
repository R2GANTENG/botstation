use crate::database::ServerRecord;
use crate::security::{shell_quote, validate_process_name};
use crate::ssh::SshManager;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pm2Process {
    pub pm_id: i64,
    pub name: String,
    pub namespace: String,
    pub status: String,
    pub mode: String,
    pub cpu: f64,
    pub memory_mb: f64,
    pub restarts: i64,
    pub uptime_ms: i64,
    pub pid: i64,
    pub interpreter: String,
    pub script_path: String,
    pub cwd: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pm2Action {
    Start,
    Stop,
    Restart,
    Reload,
    Delete,
}

pub fn list_processes(ssh: &SshManager, server: &ServerRecord) -> Result<Vec<Pm2Process>, String> {
    let (stdout, stderr, status) = ssh.exec(server, "pm2 jlist").map_err(|e| e.to_string())?;
    if status != 0 {
        return Err(if stderr.is_empty() {
            "Failed to query PM2 processes".into()
        } else {
            stderr
        });
    }
    parse_jlist(&stdout)
}

pub fn parse_jlist(raw: &str) -> Result<Vec<Pm2Process>, String> {
    let parsed: Vec<Value> =
        serde_json::from_str(raw.trim()).map_err(|e| format!("Invalid pm2 jlist output: {e}"))?;
    let mut out = Vec::with_capacity(parsed.len());
    for item in parsed {
        let env = item.get("pm2_env").unwrap_or(&Value::Null);
        let monit = item.get("monit").unwrap_or(&Value::Null);
        let mem_bytes = monit.get("memory").and_then(Value::as_f64).unwrap_or(0.0);
        out.push(Pm2Process {
            pm_id: item.get("pm_id").and_then(Value::as_i64).unwrap_or(-1),
            name: item
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("unnamed")
                .to_string(),
            namespace: env
                .get("namespace")
                .and_then(Value::as_str)
                .unwrap_or("default")
                .to_string(),
            status: env
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or("unknown")
                .to_string(),
            mode: env
                .get("exec_mode")
                .and_then(Value::as_str)
                .unwrap_or("fork_mode")
                .replace("_mode", ""),
            cpu: monit.get("cpu").and_then(Value::as_f64).unwrap_or(0.0),
            memory_mb: (mem_bytes / (1024.0 * 1024.0) * 10.0).round() / 10.0,
            restarts: env.get("restart_time").and_then(Value::as_i64).unwrap_or(0),
            uptime_ms: env.get("pm_uptime").and_then(Value::as_i64).unwrap_or(0),
            pid: item.get("pid").and_then(Value::as_i64).unwrap_or(0),
            interpreter: env
                .get("exec_interpreter")
                .and_then(Value::as_str)
                .unwrap_or("node")
                .to_string(),
            script_path: env
                .get("pm_exec_path")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            cwd: env
                .get("pm_cwd")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
        });
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::parse_jlist;

    #[test]
    fn parses_pm2_entry_script_and_working_directory() {
        let raw = r#"[{
            "pm_id": 1,
            "name": "telegram-worker",
            "pid": 123,
            "pm2_env": {
                "status": "online",
                "pm_exec_path": "/srv/bot/index.js",
                "pm_cwd": "/srv/bot"
            },
            "monit": {}
        }]"#;

        let processes = parse_jlist(raw).unwrap();
        assert_eq!(processes.len(), 1);
        assert_eq!(processes[0].script_path, "/srv/bot/index.js");
        assert_eq!(processes[0].cwd, "/srv/bot");
    }
}

pub fn control_process(
    ssh: &SshManager,
    server: &ServerRecord,
    process_name: &str,
    action: Pm2Action,
) -> Result<String, String> {
    validate_process_name(process_name).map_err(|e| e.to_string())?;
    let verb = match action {
        Pm2Action::Start => "start",
        Pm2Action::Stop => "stop",
        Pm2Action::Restart => "restart",
        Pm2Action::Reload => "reload",
        Pm2Action::Delete => "delete",
    };
    let cmd = format!("pm2 {verb} {}", shell_quote(process_name));
    let (stdout, stderr, status) = ssh.exec(server, &cmd).map_err(|e| e.to_string())?;
    if status != 0 {
        return Err(if stderr.is_empty() { stdout } else { stderr });
    }
    Ok(stdout)
}

pub fn start_process(
    ssh: &SshManager,
    server: &ServerRecord,
    name: &str,
    script_path: &str,
    namespace: &str,
    mode: &str,
    interpreter: &str,
) -> Result<String, String> {
    validate_process_name(name).map_err(|e| e.to_string())?;
    validate_process_name(namespace).map_err(|e| e.to_string())?;
    if script_path.trim().is_empty() || interpreter.trim().is_empty() {
        return Err("A script path and interpreter are required".into());
    }
    if !matches!(mode, "fork" | "cluster") {
        return Err("Invalid PM2 execution mode".into());
    }
    let exec_mode = if mode == "cluster" { "cluster" } else { "fork" };
    let cmd = format!(
        "pm2 start {} --name {} --namespace {} --interpreter {} --exec-mode {}",
        shell_quote(script_path),
        shell_quote(name),
        shell_quote(namespace),
        shell_quote(interpreter),
        shell_quote(exec_mode)
    );
    let (stdout, stderr, status) = ssh.exec(server, &cmd).map_err(|e| e.to_string())?;
    if status != 0 {
        return Err(if stderr.is_empty() { stdout } else { stderr });
    }
    Ok(stdout)
}

pub fn fetch_logs(
    ssh: &SshManager,
    server: &ServerRecord,
    process_name: &str,
    lines: u32,
) -> Result<String, String> {
    validate_process_name(process_name).map_err(|e| e.to_string())?;
    let clamped = lines.clamp(10, 500);
    let cmd = format!(
        "pm2 logs {} --nostream --lines {clamped}",
        shell_quote(process_name)
    );
    let (stdout, stderr, status) = ssh.exec(server, &cmd).map_err(|e| e.to_string())?;
    if status != 0 && stdout.is_empty() {
        return Err(stderr);
    }
    Ok(format!("{stdout}\n{stderr}"))
}
