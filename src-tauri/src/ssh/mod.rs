use crate::database::ServerRecord;
use crate::security::{load_secret, validate_host, validate_port, validate_username};
use base64::Engine;
use sha2::{Digest, Sha256};
use ssh2::Session;
use std::collections::HashMap;
use std::io::Read;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SshError {
    #[error("Connection validation failed: {0}")]
    Validation(String),
    #[error("TCP connection failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("SSH handshake failed: {0}")]
    Protocol(#[from] ssh2::Error),
    #[error("Host key mismatch! Expected {expected}, received {actual}")]
    HostKeyMismatch { expected: String, actual: String },
    #[error("Authentication failed: {0}")]
    Auth(String),
}

pub struct SshManager {
    timeout: Duration,
    ephemeral_credentials: Mutex<HashMap<String, EphemeralCredentials>>,
}

#[derive(Clone, Default)]
pub struct EphemeralCredentials {
    pub password: Option<String>,
    pub private_key: Option<String>,
    pub passphrase: Option<String>,
}

impl Default for SshManager {
    fn default() -> Self {
        Self::new()
    }
}

impl SshManager {
    pub fn new() -> Self {
        let secs = std::env::var("BOTSTATION_SSH_TIMEOUT_SECS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(15);
        Self {
            timeout: Duration::from_secs(secs.clamp(3, 60)),
            ephemeral_credentials: Mutex::new(HashMap::new()),
        }
    }

    pub fn set_ephemeral_credentials(&self, server_id: &str, credentials: EphemeralCredentials) {
        self.ephemeral_credentials
            .lock()
            .expect("SSH credential mutex poisoned")
            .insert(server_id.to_string(), credentials);
    }

    pub fn clear_ephemeral_credentials(&self, server_id: &str) {
        self.ephemeral_credentials
            .lock()
            .expect("SSH credential mutex poisoned")
            .remove(server_id);
    }

    pub fn connect(&self, server: &ServerRecord) -> Result<(Session, String), SshError> {
        validate_host(&server.host).map_err(|e| SshError::Validation(e.to_string()))?;
        validate_port(server.port).map_err(|e| SshError::Validation(e.to_string()))?;
        validate_username(&server.username).map_err(|e| SshError::Validation(e.to_string()))?;
        let credentials = self
            .ephemeral_credentials
            .lock()
            .expect("SSH credential mutex poisoned")
            .get(&server.id)
            .cloned()
            .unwrap_or_default();

        let addr = format!("{}:{}", server.host, server.port)
            .to_socket_addrs()?
            .next()
            .ok_or_else(|| SshError::Validation("Could not resolve host address".into()))?;

        let tcp = TcpStream::connect_timeout(&addr, self.timeout)?;
        tcp.set_read_timeout(Some(self.timeout))?;
        tcp.set_write_timeout(Some(self.timeout))?;

        let mut sess = Session::new()?;
        sess.set_tcp_stream(tcp);
        sess.handshake()?;

        // Compute SHA-256 fingerprint for strict host-key verification / TOFU pinning
        let fingerprint = match sess.host_key() {
            Some((key_bytes, _)) => {
                let hash = Sha256::digest(key_bytes);
                format!(
                    "SHA256:{}",
                    base64::engine::general_purpose::STANDARD_NO_PAD.encode(hash)
                )
            }
            None => "UNKNOWN".to_string(),
        };

        if let Some(expected) = &server.host_fingerprint {
            if !expected.is_empty() && expected != &fingerprint {
                return Err(SshError::HostKeyMismatch {
                    expected: expected.clone(),
                    actual: fingerprint,
                });
            }
        }

        match server.auth_method.as_str() {
            "key" => {
                let passphrase = credentials
                    .passphrase
                    .or_else(|| load_secret(&format!("server:{}:passphrase", server.id)).ok());
                if credentials.private_key.is_some() && server.key_path.is_none() {
                    return Err(SshError::Auth(
                        "Native Tauri SSH currently requires an SSH private-key file path. Pasted key text is not supported.".into(),
                    ));
                }
                let key_path = server
                    .key_path
                    .as_deref()
                    .ok_or_else(|| SshError::Auth("SSH private key file path is missing".into()))?;
                sess.userauth_pubkey_file(
                    &server.username,
                    None,
                    Path::new(key_path),
                    passphrase.as_deref(),
                )?;
            }
            "agent" => {
                sess.userauth_agent(&server.username)?;
            }
            "password" => {
                let password = credentials
                    .password
                    .or_else(|| load_secret(&format!("server:{}:password", server.id)).ok())
                    .ok_or_else(|| {
                        SshError::Auth("Password missing in session or OS vault".into())
                    })?;
                sess.userauth_password(&server.username, &password)?;
            }
            other => return Err(SshError::Auth(format!("Unsupported auth method: {other}"))),
        }

        if !sess.authenticated() {
            return Err(SshError::Auth(
                "SSH authentication rejected by remote host".into(),
            ));
        }

        sess.set_keepalive(true, 30);
        Ok((sess, fingerprint))
    }

    pub fn exec(
        &self,
        server: &ServerRecord,
        command: &str,
    ) -> Result<(String, String, i32), SshError> {
        let (sess, _) = self.connect(server)?;
        let mut channel = sess.channel_session()?;
        channel.exec(command)?;

        let mut stdout = String::new();
        channel.read_to_string(&mut stdout)?;

        let mut stderr = String::new();
        channel.stderr().read_to_string(&mut stderr)?;

        channel.wait_close()?;
        let status = channel.exit_status()?;
        Ok((stdout, stderr, status))
    }
}
