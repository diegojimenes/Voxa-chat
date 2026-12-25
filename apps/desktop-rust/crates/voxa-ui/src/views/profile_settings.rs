use egui::{ComboBox, RichText, ScrollArea, TextEdit, Ui};
use voxa_application::{AppCommand, AppState, VoxaAppController};

use crate::helpers::{avatar_color, guess_image_mime, initials_of};
use crate::theme::VoxaPalette;
use crate::widgets;

#[derive(Default)]
pub struct ProfileSettingsState {
    pub initialized_for_user: Option<String>,
    pub display_name: String,
    pub bio: String,
    pub api_url: String,
    pub ws_url: String,
    pub urls_loaded: bool,
}

pub fn render_profile_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut ProfileSettingsState,
) {
    let Some(user) = &state.current_user else {
        return;
    };
    if local.initialized_for_user.as_deref() != Some(user.id.as_str()) {
        local.display_name = user.display_name.clone();
        local.bio = user.bio.clone().unwrap_or_default();
        local.initialized_for_user = Some(user.id.clone());
    }

    ScrollArea::vertical().show(ui, |ui| {
        ui.label(RichText::new("Meu Perfil").size(18.0).strong());
        ui.separator();

        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(480.0);
            ui.horizontal(|ui| {
                widgets::avatar_circle(ui, &initials_of(&user.display_name), avatar_color(&user.id), 48.0);
                ui.vertical(|ui| {
                    ui.label(RichText::new(&user.display_name).size(16.0).strong());
                    ui.label(RichText::new(format!("@{} • {}", user.username, user.email)).small().color(palette.text_muted));
                });
            });
            ui.add_space(10.0);

            if widgets::secondary_button(ui, palette, "Alterar foto de perfil").clicked() {
                if let Some(path) = rfd::FileDialog::new()
                    .add_filter("Imagens", &["png", "jpg", "jpeg", "webp"])
                    .pick_file()
                {
                    if let Ok(bytes) = std::fs::read(&path) {
                        let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("avatar.png").to_string();
                        let mime_type = guess_image_mime(&file_name).to_string();
                        controller.dispatch(AppCommand::UploadAvatar { file_name, mime_type, bytes });
                    }
                }
            }

            ui.add_space(10.0);
            ui.label("Nome de exibição");
            ui.add(TextEdit::singleline(&mut local.display_name));
            ui.add_space(6.0);
            ui.label("Bio");
            ui.add(TextEdit::multiline(&mut local.bio).desired_rows(3));
            ui.add_space(10.0);

            if widgets::primary_button(ui, palette, "Salvar perfil").clicked() {
                controller.dispatch(AppCommand::UpdateProfile {
                    display_name: Some(local.display_name.trim().to_string()),
                    avatar_url: None,
                    bio: Some(local.bio.trim().to_string()),
                });
            }
        });
    });
}

pub fn render_settings_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut ProfileSettingsState,
) {
    if !local.urls_loaded {
        local.api_url = state.preferences.api_base_url.clone();
        local.ws_url = state.preferences.ws_base_url.clone();
        local.urls_loaded = true;
    }

    ScrollArea::vertical().show(ui, |ui| {
        ui.label(RichText::new("Configurações").size(18.0).strong());
        ui.separator();

        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(520.0);
            ui.label(RichText::new("Aparência").strong());
            let theme_lbl = if state.preferences.dark_mode {
                "Alternar para modo claro"
            } else {
                "Alternar para modo escuro"
            };
            if widgets::secondary_button(ui, palette, theme_lbl).clicked() {
                controller.dispatch(AppCommand::ToggleDarkMode);
            }

            ui.add_space(12.0);
            ui.separator();
            ui.label(RichText::new("Dispositivos de Áudio (Windows / Linux)").strong());

            let current_in = state.preferences.input_device_id.clone().unwrap_or_else(|| "Padrão do sistema".to_string());
            ComboBox::from_label("Microfone (Entrada)")
                .selected_text(current_in)
                .show_ui(ui, |ui| {
                    if ui.selectable_label(state.preferences.input_device_id.is_none(), "Padrão do sistema").clicked() {
                        controller.dispatch(AppCommand::SelectInputDevice(None));
                    }
                    for dev in &state.input_devices {
                        let selected = state.preferences.input_device_id.as_deref() == Some(dev.id.as_str());
                        if ui.selectable_label(selected, &dev.name).clicked() {
                            controller.dispatch(AppCommand::SelectInputDevice(Some(dev.id.clone())));
                        }
                    }
                });

            let current_out = state.preferences.output_device_id.clone().unwrap_or_else(|| "Padrão do sistema".to_string());
            ComboBox::from_label("Saída de Áudio")
                .selected_text(current_out)
                .show_ui(ui, |ui| {
                    if ui.selectable_label(state.preferences.output_device_id.is_none(), "Padrão do sistema").clicked() {
                        controller.dispatch(AppCommand::SelectOutputDevice(None));
                    }
                    for dev in &state.output_devices {
                        let selected = state.preferences.output_device_id.as_deref() == Some(dev.id.as_str());
                        if ui.selectable_label(selected, &dev.name).clicked() {
                            controller.dispatch(AppCommand::SelectOutputDevice(Some(dev.id.clone())));
                        }
                    }
                });

            ui.add_space(12.0);
            ui.separator();
            ui.label(RichText::new("Servidor Voxa").strong());
            ui.label(RichText::new("API URL").small().color(palette.text_muted));
            ui.add(TextEdit::singleline(&mut local.api_url));
            ui.label(RichText::new("WebSocket URL").small().color(palette.text_muted));
            ui.add(TextEdit::singleline(&mut local.ws_url));
            if widgets::secondary_button(ui, palette, "Salvar servidor").clicked() {
                controller.dispatch(AppCommand::UpdateServerUrls {
                    api_base_url: local.api_url.trim().to_string(),
                    ws_base_url: local.ws_url.trim().to_string(),
                });
            }

            ui.add_space(12.0);
            ui.separator();
            ui.label(RichText::new(format!("Versão do cliente: v{} (100% Rust)", env!("CARGO_PKG_VERSION"))).small());
            ui.horizontal(|ui| {
                if widgets::secondary_button(ui, palette, "Verificar atualizações").clicked() {
                    controller.dispatch(AppCommand::CheckClientVersion);
                }
                if widgets::danger_button(ui, palette, "Sair da conta").clicked() {
                    controller.dispatch(AppCommand::Logout);
                }
            });
        });
    });
}
