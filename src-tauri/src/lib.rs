pub mod api;
pub mod commands;
pub mod database;
pub mod deployment;
pub mod logging;
pub mod monitoring;
pub mod notifications;
pub mod pm2;
pub mod security;
pub mod sftp;
pub mod ssh;
pub mod terminal;

use database::Database;
use ssh::SshManager;
use std::sync::Arc;
use tauri::Manager;
use terminal::TerminalManager;

pub struct AppState {
    pub db: Arc<Database>,
    pub ssh: Arc<SshManager>,
    pub terminals: Arc<TerminalManager>,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    logging::init_tracing();

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let db_path = std::env::var("BOTSTATION_DB_PATH")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .map(std::path::PathBuf::from)
                .unwrap_or_else(|| {
                    let dir = app
                        .path()
                        .app_data_dir()
                        .expect("failed to resolve OS app data directory");
                    std::fs::create_dir_all(&dir).expect("failed to create app data directory");
                    dir.join("botstation.db")
                });

            let db = Arc::new(Database::open(&db_path).expect("failed to initialize SQLite database"));
            let ssh = Arc::new(SshManager::new());
            let terminals = Arc::new(TerminalManager::new());

            app.manage(AppState { db, ssh, terminals });
            tracing::info!("BotStation initialized cleanly");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::servers::list_servers,
            commands::servers::save_server,
            commands::servers::delete_server,
            commands::servers::connect_server,
            commands::servers::disconnect_server,
            commands::servers::clear_server_secret,
            commands::servers::test_server_connection,
            commands::monitoring::fetch_vps_metrics,
            commands::pm2::list_pm2_processes,
            commands::pm2::control_pm2_process,
            commands::pm2::start_pm2_process,
            commands::pm2::fetch_pm2_logs,
            commands::terminal::run_terminal_command,
            commands::sftp::list_sftp_dir,
            commands::sftp::read_sftp_file,
            commands::sftp::write_sftp_file,
            commands::sftp::make_sftp_dir,
            commands::sftp::delete_sftp_entry,
            commands::sftp::chmod_sftp_entry,
            commands::sftp::rename_sftp_entry,
            commands::sftp::upload_sftp_batch,
            commands::deployments::run_deployment,
            commands::deployments::list_deployments,
            commands::apis::probe_api_endpoint,
            commands::apis::list_api_monitors,
            commands::apis::save_api_monitor,
            commands::apis::delete_api_monitor,
            commands::bots::list_bots,
            commands::bots::save_bot,
            commands::bots::delete_bot,
            commands::notifications::send_test_notification,
            commands::settings::get_settings,
            commands::settings::save_settings,
            commands::security::list_audit_logs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BotStation desktop application");
}
