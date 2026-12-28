use tauri::Manager;

use super::commands;

const WINDOW_ICON_PNG: &[u8] = include_bytes!("../../icons/128x128.png");

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(icon) = tauri::image::Image::from_bytes(WINDOW_ICON_PNG) {
                    let _ = window.set_icon(icon);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![commands::client_version])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar o cliente Voxa");
}
