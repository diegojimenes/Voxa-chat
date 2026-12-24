#[tauri::command]
pub fn client_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}
