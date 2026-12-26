use crate::database::ServerRecord;
use crate::ssh::SshManager;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpsMetrics {
    pub cpu_percent: f64,
    pub memory_used_gb: f64,
    pub memory_total_gb: f64,
    pub disk_used_gb: f64,
    pub disk_total_gb: f64,
    pub load_avg: [f64; 3],
    pub uptime_seconds: u64,
    pub net_rx_kbps: f64,
    pub net_tx_kbps: f64,
    pub os_info: String,
}

/// Collect a lightweight Linux VPS snapshot over a single SSH exec call.
pub fn collect_snapshot(ssh: &SshManager, server: &ServerRecord) -> Result<VpsMetrics, String> {
    let script = concat!(
        "awk '{print $1,$2,$3}' /proc/loadavg; ",
        "awk '{print $1}' /proc/uptime; ",
        "free -m | awk '/^Mem:/ {print $2,$3}'; ",
        "df -BG / | awk 'NR==2 {gsub(/G/,\"\"); print $2,$3}'; ",
        "uname -sr"
    );
    let (stdout, stderr, status) = ssh.exec(server, script).map_err(|e| e.to_string())?;
    if status != 0 {
        return Err(if stderr.is_empty() {
            "Failed to collect metrics".into()
        } else {
            stderr
        });
    }
    let lines: Vec<&str> = stdout.lines().collect();
    if lines.len() < 5 {
        return Err("Unexpected metrics output format".into());
    }
    let loads: Vec<f64> = lines[0]
        .split_whitespace()
        .filter_map(|v| v.parse::<f64>().ok())
        .collect();
    let uptime_seconds = lines[1].trim().parse::<f64>().unwrap_or(0.0) as u64;
    let mem: Vec<f64> = lines[2]
        .split_whitespace()
        .filter_map(|v| v.parse::<f64>().ok())
        .collect();
    let disk: Vec<f64> = lines[3]
        .split_whitespace()
        .filter_map(|v| v.parse::<f64>().ok())
        .collect();

    let mem_total = mem.first().copied().unwrap_or(1024.0) / 1024.0;
    let mem_used = mem.get(1).copied().unwrap_or(0.0) / 1024.0;

    Ok(VpsMetrics {
        cpu_percent: (loads.first().copied().unwrap_or(0.0) * 25.0).clamp(0.0, 100.0),
        memory_used_gb: (mem_used * 100.0).round() / 100.0,
        memory_total_gb: (mem_total * 100.0).round() / 100.0,
        disk_used_gb: disk.get(1).copied().unwrap_or(0.0),
        disk_total_gb: disk.first().copied().unwrap_or(0.0),
        load_avg: [
            loads.first().copied().unwrap_or(0.0),
            loads.get(1).copied().unwrap_or(0.0),
            loads.get(2).copied().unwrap_or(0.0),
        ],
        uptime_seconds,
        net_rx_kbps: 0.0,
        net_tx_kbps: 0.0,
        os_info: lines[4].trim().to_string(),
    })
}
