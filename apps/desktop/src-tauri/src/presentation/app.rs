use tauri::Manager;

use super::commands;

#[cfg(windows)]
fn apply_windows_resource_icon(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetSystemMetrics, LoadImageW, SendMessageW, ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_SHARED,
        SM_CXICON, SM_CXSMICON, SM_CYICON, SM_CYSMICON, WM_SETICON,
    };

    // IDI_APPLICATION (32512): ID usado pelo tauri-winres ao embutir icons/icon.ico no .exe.
    // Contorna o bug do tao::WinIcon::from_rgba que passa 1 byte/pixel na máscara AND de CreateIcon.
    const APP_ICON_RESOURCE_ID: u16 = 32512;

    let Ok(hwnd) = window.hwnd() else {
        return;
    };

    unsafe {
        let hinstance = GetModuleHandleW(std::ptr::null());
        let icon_name = APP_ICON_RESOURCE_ID as usize as *const u16;

        let big_cx = GetSystemMetrics(SM_CXICON).max(32);
        let big_cy = GetSystemMetrics(SM_CYICON).max(32);
        let big_icon = LoadImageW(hinstance, icon_name, IMAGE_ICON, big_cx, big_cy, LR_SHARED);
        if !big_icon.is_null() {
            SendMessageW(hwnd.0, WM_SETICON, ICON_BIG as usize, big_icon as isize);
        }

        let small_cx = GetSystemMetrics(SM_CXSMICON).max(16);
        let small_cy = GetSystemMetrics(SM_CYSMICON).max(16);
        let small_icon = LoadImageW(
            hinstance, icon_name, IMAGE_ICON, small_cx, small_cy, LR_SHARED,
        );
        if !small_icon.is_null() {
            SendMessageW(hwnd.0, WM_SETICON, ICON_SMALL as usize, small_icon as isize);
        }
    }
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                apply_windows_resource_icon(&window);
            }
            #[cfg(not(windows))]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![commands::client_version])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar o cliente Zunir");
}
