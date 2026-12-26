use once_cell::sync::Lazy;
use regex::Regex;
use tracing_subscriber::{fmt, EnvFilter};

static SECRET_PATTERNS: Lazy<Vec<Regex>> = Lazy::new(|| {
    vec![
        Regex::new(r"(?i)(password|passwd|passphrase|secret|token|authorization)\s*[:=]\s*[^\s,;]+").unwrap(),
        Regex::new(r"\b\d{8,10}:[A-Za-z0-9_-]{35}\b").unwrap(), // Telegram bot token shape
    ]
});

pub fn init_tracing() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = fmt().with_env_filter(filter).with_target(false).try_init();
}

/// Scrubs credential-like substrings before writing diagnostic logs.
pub fn redact_secrets(input: &str) -> String {
    let mut out = input.to_string();
    for re in SECRET_PATTERNS.iter() {
        out = re.replace_all(&out, "[REDACTED]").to_string();
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_password_pairs() {
        let cleaned = redact_secrets("auth password=supersecretvalue ok");
        assert!(!cleaned.contains("supersecretvalue"));
        assert!(cleaned.contains("[REDACTED]"));
    }
}
