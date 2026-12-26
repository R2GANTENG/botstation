use keyring::Entry;
use once_cell::sync::Lazy;
use regex::Regex;
use thiserror::Error;
use url::Url;

const KEYRING_SERVICE: &str = "dev.botstation.desktop";

static HOST_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^[a-zA-Z0-9._:-]{1,253}$").unwrap()
});

static USER_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^[a-zA-Z0-9._-]{1,64}$").unwrap()
});

static SAFE_NAME_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"^[a-zA-Z0-9._:/-]{1,128}$").unwrap()
});

#[derive(Debug, Error)]
pub enum SecurityError {
    #[error("Invalid hostname or IP address")]
    InvalidHost,
    #[error("Invalid SSH port (must be 1..=65535)")]
    InvalidPort,
    #[error("Invalid SSH username")]
    InvalidUsername,
    #[error("Invalid identifier or process name")]
    InvalidIdentifier,
    #[error("Path escapes allowed directory")]
    PathTraversal,
    #[error("URL blocked by SSRF protection: {0}")]
    BlockedUrl(String),
    #[error("OS credential store error: {0}")]
    Keyring(String),
}

pub fn validate_host(host: &str) -> Result<(), SecurityError> {
    let trimmed = host.trim();
    if trimmed.is_empty() || !HOST_RE.is_match(trimmed) {
        return Err(SecurityError::InvalidHost);
    }
    Ok(())
}

pub fn validate_port(port: u16) -> Result<(), SecurityError> {
    if port == 0 {
        return Err(SecurityError::InvalidPort);
    }
    Ok(())
}

pub fn validate_username(user: &str) -> Result<(), SecurityError> {
    if !USER_RE.is_match(user.trim()) {
        return Err(SecurityError::InvalidUsername);
    }
    Ok(())
}

pub fn validate_process_name(name: &str) -> Result<(), SecurityError> {
    if !SAFE_NAME_RE.is_match(name.trim()) {
        return Err(SecurityError::InvalidIdentifier);
    }
    Ok(())
}

/// Strictly single-quote POSIX shell arguments to prevent injection.
pub fn shell_quote(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "'\"'\"'"))
}

/// Normalize a remote POSIX path and ensure it stays under the requested base.
pub fn confine_remote_path(base: &str, requested: &str) -> Result<String, SecurityError> {
    if requested.contains('\0') {
        return Err(SecurityError::PathTraversal);
    }
    let normalized_base = normalize_posix_path(base);
    let candidate = if requested.starts_with('/') {
        normalize_posix_path(requested)
    } else {
        normalize_posix_path(&format!("{normalized_base}/{requested}"))
    };

    if normalized_base == "/" {
        return Ok(candidate);
    }
    if candidate == normalized_base || candidate.starts_with(&format!("{normalized_base}/")) {
        Ok(candidate)
    } else {
        Err(SecurityError::PathTraversal)
    }
}

fn normalize_posix_path(path: &str) -> String {
    let mut stack: Vec<&str> = Vec::new();
    for segment in path.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                stack.pop();
            }
            s => stack.push(s),
        }
    }
    if stack.is_empty() {
        "/".to_string()
    } else {
        format!("/{}", stack.join("/"))
    }
}

/// Validate external HTTP(S) endpoint URLs against loopback and metadata ranges.
pub fn validate_monitor_url(raw: &str, allow_private: bool) -> Result<Url, SecurityError> {
    let parsed = Url::parse(raw.trim()).map_err(|e| SecurityError::BlockedUrl(e.to_string()))?;
    match parsed.scheme() {
        "http" | "https" => {}
        _ => return Err(SecurityError::BlockedUrl("Only http and https schemes are allowed".into())),
    }
    if let Some(host) = parsed.host_str() {
        let lower = host.to_lowercase();
        if lower == "169.254.169.254" || lower == "metadata.google.internal" {
            return Err(SecurityError::BlockedUrl("Cloud metadata endpoints are blocked".into()));
        }
        if !allow_private && (lower == "localhost" || lower == "127.0.0.1" || lower == "::1") {
            return Err(SecurityError::BlockedUrl("Loopback endpoints require explicit opt-in".into()));
        }
    }
    Ok(parsed)
}

/// Store a secret (SSH password, key passphrase, or Telegram token) in the OS vault.
pub fn store_secret(key_id: &str, secret: &str) -> Result<(), SecurityError> {
    let entry = Entry::new(KEYRING_SERVICE, key_id)
        .map_err(|e| SecurityError::Keyring(e.to_string()))?;
    entry
        .set_password(secret)
        .map_err(|e| SecurityError::Keyring(e.to_string()))
}

pub fn load_secret(key_id: &str) -> Result<String, SecurityError> {
    let entry = Entry::new(KEYRING_SERVICE, key_id)
        .map_err(|e| SecurityError::Keyring(e.to_string()))?;
    entry
        .get_password()
        .map_err(|e| SecurityError::Keyring(e.to_string()))
}

pub fn delete_secret(key_id: &str) -> Result<(), SecurityError> {
    let entry = Entry::new(KEYRING_SERVICE, key_id)
        .map_err(|e| SecurityError::Keyring(e.to_string()))?;
    let _ = entry.delete_credential();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_path_traversal() {
        assert!(confine_remote_path("/home/deploy", "../../etc/passwd").is_err());
        assert_eq!(
            confine_remote_path("/home/deploy", "apps/bot").unwrap(),
            "/home/deploy/apps/bot"
        );
        assert_eq!(confine_remote_path("/", "/etc/ssh").unwrap(), "/etc/ssh");
        assert_eq!(confine_remote_path("/", "../etc/ssh").unwrap(), "/etc/ssh");
    }

    #[test]
    fn quotes_shell_args_safely() {
        assert_eq!(shell_quote("my-bot'; rm -rf /"), "'my-bot'\"'\"'; rm -rf /'");
    }

    #[test]
    fn blocks_metadata_ssrf() {
        assert!(validate_monitor_url("http://169.254.169.254/latest/meta-data", true).is_err());
        assert!(validate_monitor_url("file:///etc/passwd", false).is_err());
        assert!(validate_monitor_url("https://api.example.com/health", false).is_ok());
    }
}
