use super::commands;

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::client_version])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar o cliente Voxa");
}
