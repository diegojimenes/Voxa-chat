use egui::{Align, Layout, RichText, TextEdit, Ui, Vec2};
use voxa_application::{AppCommand, AppState, VoxaAppController};

use crate::theme::VoxaPalette;
use crate::widgets;

#[derive(Default)]
pub struct AuthViewState {
    pub register_mode: bool,
    pub identifier: String,
    pub password: String,
    pub invite_code: String,
    pub username: String,
    pub display_name: String,
    pub email: String,
    pub show_server_config: bool,
    pub api_url_input: String,
    pub ws_url_input: String,
    pub urls_initialized: bool,
}

pub fn render_auth_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut AuthViewState,
) {
    if !local.urls_initialized {
        local.api_url_input = state.preferences.api_base_url.clone();
        local.ws_url_input = state.preferences.ws_base_url.clone();
        local.urls_initialized = true;
    }

    ui.with_layout(Layout::top_down(Align::Center), |ui| {
        ui.add_space(36.0);

        ui.label(
            RichText::new("VOXA")
                .size(28.0)
                .strong()
                .color(palette.accent),
        );
        ui.label(
            RichText::new("Cliente Desktop Nativo em Rust (Windows & Linux)")
                .size(13.0)
                .color(palette.text_muted),
        );
        ui.add_space(18.0);

        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(400.0);

            ui.horizontal(|ui| {
                if ui
                    .selectable_label(!local.register_mode, "Entrar")
                    .clicked()
                {
                    local.register_mode = false;
                }
                if ui
                    .selectable_label(local.register_mode, "Criar conta com convite")
                    .clicked()
                {
                    local.register_mode = true;
                }
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    let mode_label = if state.preferences.dark_mode {
                        "Claro"
                    } else {
                        "Escuro"
                    };
                    if widgets::secondary_button(ui, palette, mode_label).clicked() {
                        controller.dispatch(AppCommand::ToggleDarkMode);
                    }
                });
            });

            ui.separator();
            ui.add_space(8.0);

            if let Some(err) = &state.auth_error {
                widgets::alert_banner(ui, palette, err, true);
                ui.add_space(8.0);
            }

            if !local.register_mode {
                ui.label(RichText::new("Usuário ou e-mail").color(palette.text_secondary));
                ui.add_sized(
                    Vec2::new(380.0, 32.0),
                    TextEdit::singleline(&mut local.identifier).hint_text("@usuario ou email"),
                );
                ui.add_space(8.0);

                ui.label(RichText::new("Senha").color(palette.text_secondary));
                let pw_resp = ui.add_sized(
                    Vec2::new(380.0, 32.0),
                    TextEdit::singleline(&mut local.password)
                        .password(true)
                        .hint_text("Sua senha"),
                );
                ui.add_space(14.0);

                let submit_enter =
                    pw_resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                let clicked = widgets::primary_button(
                    ui,
                    palette,
                    if state.auth_loading {
                        "Entrando..."
                    } else {
                        "Entrar no Voxa"
                    },
                )
                .clicked();

                if (clicked || submit_enter)
                    && !state.auth_loading
                    && !local.identifier.trim().is_empty()
                    && !local.password.is_empty()
                {
                    controller.dispatch(AppCommand::Login {
                        identifier: local.identifier.trim().to_string(),
                        password: local.password.clone(),
                    });
                }
            } else {
                ui.label(RichText::new("Código de convite").color(palette.text_secondary));
                ui.add_sized(
                    Vec2::new(380.0, 30.0),
                    TextEdit::singleline(&mut local.invite_code).hint_text("Ex: VOXA-XXXX"),
                );
                ui.add_space(6.0);

                ui.label(RichText::new("Nome de exibição").color(palette.text_secondary));
                ui.add_sized(
                    Vec2::new(380.0, 30.0),
                    TextEdit::singleline(&mut local.display_name).hint_text("Seu nome"),
                );
                ui.add_space(6.0);

                ui.label(RichText::new("Username").color(palette.text_secondary));
                ui.add_sized(
                    Vec2::new(380.0, 30.0),
                    TextEdit::singleline(&mut local.username).hint_text("apenas letras/números/_"),
                );
                ui.add_space(6.0);

                ui.label(RichText::new("E-mail").color(palette.text_secondary));
                ui.add_sized(
                    Vec2::new(380.0, 30.0),
                    TextEdit::singleline(&mut local.email).hint_text("voce@exemplo.com"),
                );
                ui.add_space(6.0);

                ui.label(RichText::new("Senha").color(palette.text_secondary));
                ui.add_sized(
                    Vec2::new(380.0, 30.0),
                    TextEdit::singleline(&mut local.password)
                        .password(true)
                        .hint_text("Mínimo 8 caracteres"),
                );
                ui.add_space(12.0);

                if widgets::primary_button(
                    ui,
                    palette,
                    if state.auth_loading {
                        "Criando conta..."
                    } else {
                        "Criar conta"
                    },
                )
                .clicked()
                    && !state.auth_loading
                {
                    controller.dispatch(AppCommand::Register {
                        invite_code: local.invite_code.trim().to_string(),
                        username: local.username.trim().to_string(),
                        display_name: local.display_name.trim().to_string(),
                        email: local.email.trim().to_string(),
                        password: local.password.clone(),
                    });
                }
            }

            ui.add_space(12.0);
            ui.separator();

            if ui
                .selectable_label(
                    local.show_server_config,
                    format!("Servidor: {}", state.preferences.api_base_url),
                )
                .clicked()
            {
                local.show_server_config = !local.show_server_config;
            }

            if local.show_server_config {
                ui.add_space(6.0);
                ui.label(RichText::new("API URL").small().color(palette.text_muted));
                ui.add_sized(
                    Vec2::new(380.0, 28.0),
                    TextEdit::singleline(&mut local.api_url_input),
                );
                ui.label(RichText::new("WebSocket URL").small().color(palette.text_muted));
                ui.add_sized(
                    Vec2::new(380.0, 28.0),
                    TextEdit::singleline(&mut local.ws_url_input),
                );
                ui.add_space(6.0);
                if widgets::secondary_button(ui, palette, "Aplicar servidor").clicked() {
                    controller.dispatch(AppCommand::UpdateServerUrls {
                        api_base_url: local.api_url_input.trim().to_string(),
                        ws_base_url: local.ws_url_input.trim().to_string(),
                    });
                }
            }
        });
    });
}
