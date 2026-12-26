use crate::database::ServerRecord;
use crate::security::{shell_quote, validate_process_name};
use crate::ssh::SshManager;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeploymentRequest {
    pub server_id: String,
    pub app_dir: String,
    pub branch: String,
    pub pm2_process: String,
    pub run_build: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeploymentOutcome {
    pub success: bool,
    pub commit_sha: Option<String>,
    pub log: String,
}

pub fn execute_deploy(
    ssh: &SshManager,
    server: &ServerRecord,
    req: &DeploymentRequest,
) -> Result<DeploymentOutcome, String> {
    validate_process_name(&req.branch).map_err(|e| e.to_string())?;
    validate_process_name(&req.pm2_process).map_err(|e| e.to_string())?;

    let mut steps = vec![
        format!("cd {}", shell_quote(&req.app_dir)),
        format!("git fetch --all && git checkout {} && git pull --ff-only", shell_quote(&req.branch)),
    ];
    if req.run_build {
        steps.push("npm ci --omit=dev && npm run build".to_string());
    }
    steps.push(format!("pm2 reload {}", shell_quote(&req.pm2_process)));
    steps.push("git rev-parse --short HEAD".to_string());

    let combined = steps.join(" && ");
    let (stdout, stderr, status) = ssh.exec(server, &combined).map_err(|e| e.to_string())?;
    let commit_sha = stdout.lines().last().map(|s| s.trim().to_string()).filter(|s| !s.is_empty());

    Ok(DeploymentOutcome {
        success: status == 0,
        commit_sha,
        log: if stderr.is_empty() {
            stdout
        } else {
            format!("{stdout}\n{stderr}")
        },
    })
}
