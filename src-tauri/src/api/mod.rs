use crate::security::validate_monitor_url;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub url: String,
    pub ok: bool,
    pub status_code: Option<u16>,
    pub latency_ms: u64,
    pub error: Option<String>,
}

pub async fn probe_endpoint(url: &str, expected_status: u16, allow_private: bool) -> ProbeResult {
    let parsed = match validate_monitor_url(url, allow_private) {
        Ok(u) => u,
        Err(e) => {
            return ProbeResult {
                url: url.to_string(),
                ok: false,
                status_code: None,
                latency_ms: 0,
                error: Some(e.to_string()),
            }
        }
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap_or_default();

    let start = Instant::now();
    match client.get(parsed).send().await {
        Ok(resp) => {
            let code = resp.status().as_u16();
            ProbeResult {
                url: url.to_string(),
                ok: code == expected_status,
                status_code: Some(code),
                latency_ms: start.elapsed().as_millis() as u64,
                error: None,
            }
        }
        Err(err) => ProbeResult {
            url: url.to_string(),
            ok: false,
            status_code: None,
            latency_ms: start.elapsed().as_millis() as u64,
            error: Some(err.to_string()),
        },
    }
}
