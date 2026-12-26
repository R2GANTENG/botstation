use crate::database::ServerRecord;
use crate::security::confine_remote_path;
use crate::ssh::SshManager;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::path::Path;

const MAX_FILE_READ_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub permissions: String,
    pub modified_epoch: u64,
}

pub fn list_dir(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
) -> Result<Vec<SftpEntry>, String> {
    let safe = confine_remote_path(base_dir, target_path).map_err(|e| e.to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    let sftp = sess.sftp().map_err(|e| e.to_string())?;
    let entries = sftp.readdir(Path::new(&safe)).map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for (path_buf, stat) in entries {
        let name = path_buf
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        if name.is_empty() || name == "." || name == ".." {
            continue;
        }
        let perm_mode = stat.perm.unwrap_or(0) & 0o777;
        out.push(SftpEntry {
            name,
            path: path_buf.to_string_lossy().to_string(),
            is_dir: stat.is_dir(),
            size_bytes: stat.size.unwrap_or(0),
            permissions: format!("{perm_mode:03o}"),
            modified_epoch: stat.mtime.unwrap_or(0),
        });
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.cmp(&b.name)));
    Ok(out)
}

pub fn read_file(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
) -> Result<String, String> {
    let safe = confine_remote_path(base_dir, target_path).map_err(|e| e.to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    let sftp = sess.sftp().map_err(|e| e.to_string())?;
    let file = sftp.open(Path::new(&safe)).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take(MAX_FILE_READ_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_FILE_READ_BYTES {
        return Err("File exceeds the 2 MiB read limit".into());
    }
    String::from_utf8(bytes).map_err(|e| format!("File is not valid UTF-8 text: {e}"))
}

pub fn write_file(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
    contents: &str,
) -> Result<(), String> {
    write_file_bytes(ssh, server, base_dir, target_path, contents.as_bytes())
}

pub fn write_file_bytes(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
    contents: &[u8],
) -> Result<(), String> {
    let safe = confine_remote_path(base_dir, target_path).map_err(|e| e.to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    let sftp = sess.sftp().map_err(|e| e.to_string())?;
    let mut file = sftp.create(Path::new(&safe)).map_err(|e| e.to_string())?;
    file.write_all(contents).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn create_dir(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
) -> Result<(), String> {
    let safe = confine_remote_path(base_dir, target_path).map_err(|e| e.to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    sess.sftp()
        .map_err(|e| e.to_string())?
        .mkdir(Path::new(&safe), 0o755)
        .map_err(|e| e.to_string())
}

pub fn rename_entry(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    from_path: &str,
    to_path: &str,
) -> Result<(), String> {
    let safe_from = confine_remote_path(base_dir, from_path).map_err(|e| e.to_string())?;
    let safe_to = confine_remote_path(base_dir, to_path).map_err(|e| e.to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    sess.sftp()
        .map_err(|e| e.to_string())?
        .rename(Path::new(&safe_from), Path::new(&safe_to), None)
        .map_err(|e| e.to_string())
}

pub fn delete_entry(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
    is_dir: bool,
) -> Result<(), String> {
    let safe = confine_remote_path(base_dir, target_path).map_err(|e| e.to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    let sftp = sess.sftp().map_err(|e| e.to_string())?;
    if is_dir {
        sftp.rmdir(Path::new(&safe)).map_err(|e| e.to_string())
    } else {
        sftp.unlink(Path::new(&safe)).map_err(|e| e.to_string())
    }
}

pub fn chmod_entry(
    ssh: &SshManager,
    server: &ServerRecord,
    base_dir: &str,
    target_path: &str,
    octal_mode: &str,
) -> Result<(), String> {
    let safe = confine_remote_path(base_dir, target_path).map_err(|e| e.to_string())?;
    let perm = u32::from_str_radix(octal_mode.trim(), 8)
        .map_err(|_| "Permissions must be a valid octal value such as 644 or 755".to_string())?;
    let (sess, _) = ssh.connect(server).map_err(|e| e.to_string())?;
    let sftp = sess.sftp().map_err(|e| e.to_string())?;
    let mut stat = sftp.stat(Path::new(&safe)).map_err(|e| e.to_string())?;
    stat.perm = Some(perm & 0o777);
    sftp.setstat(Path::new(&safe), stat)
        .map_err(|e| e.to_string())
}
