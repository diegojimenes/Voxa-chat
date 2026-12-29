#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod helpers;
mod icons;
mod media_cache;
mod theme;
mod views;
mod widgets;

use std::sync::Arc;

use eframe::egui;
use tracing_subscriber::EnvFilter;
use voxa_application::{AppCommand, VoxaAppController};
use voxa_audio::NativeAudioEngine;
use voxa_infra::{LocalJsonStorage, SocketIoRealtimeClient, VoxaHttpClient};

use crate::app::VoxaDesktopApp;

const VOXA_ICON_PNG: &[u8] = include_bytes!("../../../../desktop/src-tauri/icons/128x128.png");

fn main() -> eframe::Result<()> {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .try_init();

    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("Falha ao inicializar Tokio runtime");

    let controller = runtime.block_on(async {
        let storage =
            Arc::new(LocalJsonStorage::new().expect("Falha ao inicializar storage local"));
        let api = Arc::new(VoxaHttpClient::from_env().expect("Falha ao inicializar HTTP client"));
        let realtime = Arc::new(SocketIoRealtimeClient::new());
        let audio = Arc::new(NativeAudioEngine::new());

        let ctrl = VoxaAppController::new(api, realtime, storage, audio);
        ctrl.dispatch(AppCommand::Bootstrap);
        ctrl
    });

    let mut viewport = egui::ViewportBuilder::default()
        .with_title("Zunir")
        .with_inner_size([1280.0, 800.0])
        .with_min_inner_size([920.0, 620.0]);

    if let Ok(icon) = eframe::icon_data::from_png_bytes(VOXA_ICON_PNG) {
        viewport = viewport.with_icon(Arc::new(icon));
    }

    let native_options = eframe::NativeOptions {
        viewport,
        ..Default::default()
    };

    let runtime_handle = runtime.handle().clone();
    let ctrl_for_shutdown = controller.clone();
    let result = eframe::run_native(
        "Zunir",
        native_options,
        Box::new(move |cc| {
            theme::install_system_fonts(&cc.egui_ctx);
            egui_extras::install_image_loaders(&cc.egui_ctx);
            Ok(Box::new(VoxaDesktopApp::new(controller, runtime_handle)))
        }),
    );

    ctrl_for_shutdown.shutdown();
    drop(runtime);
    result
}
