use egui::{
    Align, Color32, CornerRadius, Frame, Layout, Margin, RichText, ScrollArea, Stroke, TextEdit,
    Ui, Vec2,
};
use voxa_application::{AppCommand, AppState, VoxaAppController};

use crate::icons::{self, VoxaIcon};
use crate::theme::{VoxaPalette, RADIUS_LG, RADIUS_PILL};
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

    ScrollArea::vertical().show(ui, |ui| {
        ui.with_layout(Layout::top_down(Align::Center), |ui| {
            ui.add_space(40.0);

            Frame::new()
                .fill(palette.bg_surface)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .corner_radius(CornerRadius::same(RADIUS_LG))
                .shadow(palette.card_shadow())
                .inner_margin(Margin::same(28))
                .show(ui, |ui| {
                    let card_w = (ui.available_width() - 32.0).clamp(320.0, 384.0);
                    ui.set_width(card_w);

                    // Topo: marca centralizada + toggle tema à direita
                    widgets::row_rtl(ui, |ui| {
                        let theme_icon = if state.preferences.dark_mode {
                            VoxaIcon::Sun
                        } else {
                            VoxaIcon::Moon
                        };
                        if icons::icon_button_styled(
                            ui,
                            theme_icon,
                            Vec2::splat(30.0),
                            palette.text_secondary,
                            palette.bg_control,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            "Alternar tema",
                        )
                        .clicked()
                        {
                            controller.dispatch(AppCommand::ToggleDarkMode);
                        }

                        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                            widgets::voxa_brand_mark(ui, palette, 32.0);
                            ui.add_space(4.0);
                            ui.vertical(|ui| {
                                ui.label(
                                    RichText::new("Voxa")
                                        .size(20.0)
                                        .strong()
                                        .color(palette.text_primary),
                                );
                                ui.label(
                                    RichText::new("Desktop nativo")
                                        .size(12.0)
                                        .color(palette.text_muted),
                                );
                            });
                        });
                    });

                    ui.add_space(16.0);

                    // Abas em pílula (Entrar | Criar conta)
                    Frame::new()
                        .fill(palette.bg_control)
                        .corner_radius(CornerRadius::same(RADIUS_PILL))
                        .inner_margin(Margin::same(3))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            let half = (ui.available_width() - 4.0) * 0.5;
                            ui.horizontal(|ui| {
                                ui.spacing_mut().item_spacing.x = 4.0;
                                for (is_reg, lbl) in [(false, "Entrar"), (true, "Criar conta")] {
                                    let active = local.register_mode == is_reg;
                                    let fill = if active {
                                        if palette.dark_mode {
                                            palette.bg_control_active
                                        } else {
                                            palette.bg_surface
                                        }
                                    } else {
                                        Color32::TRANSPARENT
                                    };
                                    let stroke = if active {
                                        Stroke::new(1.0_f32, palette.border)
                                    } else {
                                        Stroke::NONE
                                    };
                                    let resp = ui
                                        .scope(|ui| {
                                            let v = ui.visuals_mut();
                                            v.widgets.inactive.weak_bg_fill = fill;
                                            v.widgets.inactive.bg_fill = fill;
                                            v.widgets.inactive.bg_stroke = stroke;
                                            ui.add_sized(
                                                Vec2::new(half, 32.0),
                                                egui::Button::new(
                                                    RichText::new(lbl).strong().color(if active {
                                                        palette.text_primary
                                                    } else {
                                                        palette.text_secondary
                                                    }),
                                                )
                                                .corner_radius(CornerRadius::same(RADIUS_PILL)),
                                            )
                                        })
                                        .inner;
                                    if resp.clicked() {
                                        local.register_mode = is_reg;
                                    }
                                }
                            });
                        });

                    ui.add_space(14.0);

                    if let Some(err) = &state.auth_error {
                        widgets::alert_banner(ui, palette, err, true);
                        ui.add_space(10.0);
                    }

                    let field_w = ui.available_width();
                    if !local.register_mode {
                        ui.label(RichText::new("Usuário ou e-mail").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(field_w, 38.0),
                            TextEdit::singleline(&mut local.identifier)
                                .hint_text("@usuario ou email"),
                        );
                        ui.add_space(10.0);

                        ui.label(RichText::new("Senha").color(palette.text_secondary));
                        let pw_resp = ui.add_sized(
                            Vec2::new(field_w, 38.0),
                            TextEdit::singleline(&mut local.password)
                                .password(true)
                                .hint_text("Sua senha"),
                        );
                        ui.add_space(16.0);

                        let submit_enter =
                            pw_resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                        let clicked = widgets::primary_button_full_width(
                            ui,
                            palette,
                            if state.auth_loading {
                                "Entrando..."
                            } else {
                                "Entrar no Voxa"
                            },
                            38.0,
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
                            Vec2::new(field_w, 36.0),
                            TextEdit::singleline(&mut local.invite_code)
                                .hint_text("Ex: VOXA-XXXX"),
                        );
                        ui.add_space(8.0);

                        ui.label(RichText::new("Nome de exibição").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(field_w, 36.0),
                            TextEdit::singleline(&mut local.display_name).hint_text("Seu nome"),
                        );
                        ui.add_space(8.0);

                        ui.label(RichText::new("Username").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(field_w, 36.0),
                            TextEdit::singleline(&mut local.username)
                                .hint_text("apenas letras, números e _"),
                        );
                        ui.add_space(8.0);

                        ui.label(RichText::new("E-mail").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(field_w, 36.0),
                            TextEdit::singleline(&mut local.email)
                                .hint_text("voce@exemplo.com"),
                        );
                        ui.add_space(8.0);

                        ui.label(RichText::new("Senha").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(field_w, 36.0),
                            TextEdit::singleline(&mut local.password)
                                .password(true)
                                .hint_text("Mínimo 8 caracteres"),
                        );
                        ui.add_space(16.0);

                        if widgets::primary_button_full_width(
                            ui,
                            palette,
                            if state.auth_loading {
                                "Criando conta..."
                            } else {
                                "Criar conta"
                            },
                            38.0,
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

                    ui.add_space(14.0);
                    ui.separator();
                    ui.add_space(6.0);

                    if widgets::icon_text_button(
                        ui,
                        palette,
                        if local.show_server_config {
                            VoxaIcon::ChevronDown
                        } else {
                            VoxaIcon::ChevronRight
                        },
                        &format!("Servidor: {}", state.preferences.api_base_url),
                        local.show_server_config,
                    )
                    .clicked()
                    {
                        local.show_server_config = !local.show_server_config;
                    }

                    if local.show_server_config {
                        ui.add_space(8.0);
                        ui.label(RichText::new("API URL").small().color(palette.text_muted));
                        ui.add_sized(
                            Vec2::new(field_w, 32.0),
                            TextEdit::singleline(&mut local.api_url_input),
                        );
                        ui.add_space(4.0);
                        ui.label(
                            RichText::new("WebSocket URL")
                                .small()
                                .color(palette.text_muted),
                        );
                        ui.add_sized(
                            Vec2::new(field_w, 32.0),
                            TextEdit::singleline(&mut local.ws_url_input),
                        );
                        ui.add_space(8.0);
                        if widgets::secondary_button(ui, palette, "Aplicar servidor").clicked() {
                            controller.dispatch(AppCommand::UpdateServerUrls {
                                api_base_url: local.api_url_input.trim().to_string(),
                                ws_base_url: local.ws_url_input.trim().to_string(),
                            });
                        }
                    }
                });
            ui.add_space(32.0);
        });
    });
}
