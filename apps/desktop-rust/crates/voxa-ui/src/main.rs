#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod helpers;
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
        let storage = Arc::new(LocalJsonStorage::new().expect("Falha ao inicializar storage local"));
        let api = Arc::new(VoxaHttpClient::from_env().expect("Falha ao inicializar HTTP client"));
        let realtime = Arc::new(SocketIoRealtimeClient::new());
        let audio = Arc::new(NativeAudioEngine::new());

        let ctrl = VoxaAppController::new(api, realtime, storage, audio);
        ctrl.dispatch(AppCommand::Bootstrap);
        ctrl
    });

    let native_options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("Voxa")
            .with_inner_size([1280.0, 820.0])
            .with_min_inner_size([960.0, 620.0]),
        ..Default::default()
    };

    let ctrl_for_shutdown = controller.clone();
    let result = eframe::run_native(
        "Voxa",
        native_options,
        Box::new(move |cc| {
            egui_extras::install_image_loaders(&cc.egui_ctx);
            Ok(Box::new(VoxaDesktopApp::new(controller)))
        }),
    );

    ctrl_for_shutdown.shutdown();
    drop(runtime);
    result
}

