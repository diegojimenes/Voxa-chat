use egui::{
    Align, ComboBox, CornerRadius, Frame, Layout, Margin, RichText, ScrollArea, Sense, Stroke,
    TextEdit, Ui, Vec2,
};
use voxa_application::{AppCommand, AppState, VoxaAppController};

use crate::helpers::{avatar_color, guess_image_mime, initials_of};
use crate::icons::{paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{VoxaPalette, RADIUS_SM};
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
    media_cache: &RemoteImageCache,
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

    ScrollArea::vertical()
        .id_salt("voxa_profile_scroll")
        .show(ui, |ui| {
            ui.with_layout(Layout::top_down(Align::Center), |ui| {
                let col_w = ui.available_width().clamp(360.0, 580.0);
                ui.allocate_ui_with_layout(
                    Vec2::new(col_w, 0.0),
                    Layout::top_down(Align::LEFT),
                    |ui| {
                        ui.label(
                            RichText::new("Perfil e Bio")
                                .size(19.0)
                                .strong()
                                .color(palette.text_primary),
                        );
                        ui.add_space(10.0);

                        widgets::card_frame(palette).show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.horizontal(|ui| {
                                media_cache.show_avatar(
                                    ui,
                                    palette,
                                    user.avatar_url.as_deref(),
                                    &initials_of(&user.display_name),
                                    avatar_color(&user.id),
                                    56.0,
                                    &state.preferences.api_base_url,
                                    state.access_token.as_deref(),
                                );
                                ui.add_space(6.0);
                                ui.vertical(|ui| {
                                    ui.label(
                                        RichText::new(&user.display_name)
                                            .size(16.5)
                                            .strong()
                                            .color(palette.text_primary),
                                    );
                                    ui.label(
                                        RichText::new(format!(
                                            "@{} • {}",
                                            user.username, user.email
                                        ))
                                        .size(12.5)
                                        .color(palette.text_muted),
                                    );
                                });
                            });
                            ui.add_space(12.0);

                            if widgets::secondary_button(ui, palette, "Alterar foto de perfil")
                                .clicked()
                            {
                                if let Some(path) = rfd::FileDialog::new()
                                    .add_filter("Imagens", &["png", "jpg", "jpeg", "webp"])
                                    .pick_file()
                                {
                                    if let Ok(bytes) = std::fs::read(&path) {
                                        let file_name = path
                                            .file_name()
                                            .and_then(|n| n.to_str())
                                            .unwrap_or("avatar.png")
                                            .to_string();
                                        let mime_type = guess_image_mime(&file_name).to_string();
                                        controller.dispatch(AppCommand::UploadAvatar {
                                            file_name,
                                            mime_type,
                                            bytes,
                                        });
                                    }
                                }
                            }

                            ui.add_space(14.0);
                            ui.label(
                                RichText::new("Nome de exibição").color(palette.text_secondary),
                            );
                            ui.add_sized(
                                Vec2::new(ui.available_width().min(440.0), 34.0),
                                TextEdit::singleline(&mut local.display_name),
                            );
                            ui.add_space(8.0);

                            ui.label(RichText::new("Bio").color(palette.text_secondary));
                            ui.add_sized(
                                Vec2::new(ui.available_width().min(440.0), 76.0),
                                TextEdit::multiline(&mut local.bio).desired_rows(3),
                            );
                            ui.add_space(14.0);

                            if widgets::primary_button(ui, palette, "Salvar perfil").clicked() {
                                controller.dispatch(AppCommand::UpdateProfile {
                                    display_name: Some(local.display_name.trim().to_string()),
                                    avatar_url: None,
                                    bio: Some(local.bio.trim().to_string()),
                                });
                            }
                        });
                    },
                );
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

    ScrollArea::vertical()
        .id_salt("voxa_settings_scroll")
        .show(ui, |ui| {
            ui.with_layout(Layout::top_down(Align::Center), |ui| {
                let col_w = ui.available_width().clamp(360.0, 580.0);
                ui.allocate_ui_with_layout(
                    Vec2::new(col_w, 0.0),
                    Layout::top_down(Align::LEFT),
                    |ui| {
                        ui.label(
                            RichText::new("Configurações")
                                .size(19.0)
                                .strong()
                                .color(palette.text_primary),
                        );
                        ui.add_space(10.0);

                        // Card 1: Aparência (Light Glass vs Dark Glass)
                        widgets::card_frame(palette).show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.label(
                                RichText::new("Aparência")
                                    .size(15.0)
                                    .strong()
                                    .color(palette.text_primary),
                            );
                            ui.label(
                                RichText::new("Escolha o visual Liquid Glass do cliente.")
                                    .size(12.5)
                                    .color(palette.text_muted),
                            );
                            ui.add_space(10.0);

                            let half_w = ((ui.available_width() - 10.0) * 0.5).max(150.0);
                            ui.horizontal(|ui| {
                                if theme_preview_card(
                                    ui,
                                    palette,
                                    half_w,
                                    "Light Glass",
                                    "Claro e arejado",
                                    VoxaIcon::Sun,
                                    VoxaPalette::light(),
                                    !state.preferences.dark_mode,
                                )
                                .clicked()
                                    && state.preferences.dark_mode
                                {
                                    controller.dispatch(AppCommand::ToggleDarkMode);
                                }
                                ui.add_space(6.0);
                                if theme_preview_card(
                                    ui,
                                    palette,
                                    half_w,
                                    "Dark Glass",
                                    "Escuro de alto contraste",
                                    VoxaIcon::Moon,
                                    VoxaPalette::dark(),
                                    state.preferences.dark_mode,
                                )
                                .clicked()
                                    && !state.preferences.dark_mode
                                {
                                    controller.dispatch(AppCommand::ToggleDarkMode);
                                }
                            });
                        });

                        ui.add_space(12.0);

                        // Card 2: Áudio
                        widgets::card_frame(palette).show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.label(
                                RichText::new("Áudio (Windows / Linux)")
                                    .size(15.0)
                                    .strong()
                                    .color(palette.text_primary),
                            );
                            ui.add_space(8.0);

                            let current_in = state
                                .preferences
                                .input_device_id
                                .as_deref()
                                .and_then(|id| {
                                    state
                                        .input_devices
                                        .iter()
                                        .find(|d| d.id == id)
                                        .map(|d| d.name.clone())
                                })
                                .unwrap_or_else(|| "Padrão do sistema".to_string());
                            ComboBox::from_label("Microfone (Entrada)")
                                .selected_text(current_in)
                                .show_ui(ui, |ui| {
                                    if ui
                                        .selectable_label(
                                            state.preferences.input_device_id.is_none(),
                                            "Padrão do sistema",
                                        )
                                        .clicked()
                                    {
                                        controller.dispatch(AppCommand::SelectInputDevice(None));
                                    }
                                    for dev in &state.input_devices {
                                        let selected = state.preferences.input_device_id.as_deref()
                                            == Some(dev.id.as_str());
                                        if ui.selectable_label(selected, &dev.name).clicked() {
                                            controller.dispatch(AppCommand::SelectInputDevice(
                                                Some(dev.id.clone()),
                                            ));
                                        }
                                    }
                                });

                            ui.add_space(6.0);

                            let current_out = state
                                .preferences
                                .output_device_id
                                .as_deref()
                                .and_then(|id| {
                                    state
                                        .output_devices
                                        .iter()
                                        .find(|d| d.id == id)
                                        .map(|d| d.name.clone())
                                })
                                .unwrap_or_else(|| "Padrão do sistema".to_string());
                            ComboBox::from_label("Saída de Áudio")
                                .selected_text(current_out)
                                .show_ui(ui, |ui| {
                                    if ui
                                        .selectable_label(
                                            state.preferences.output_device_id.is_none(),
                                            "Padrão do sistema",
                                        )
                                        .clicked()
                                    {
                                        controller.dispatch(AppCommand::SelectOutputDevice(None));
                                    }
                                    for dev in &state.output_devices {
                                        let selected =
                                            state.preferences.output_device_id.as_deref()
                                                == Some(dev.id.as_str());
                                        if ui.selectable_label(selected, &dev.name).clicked() {
                                            controller.dispatch(AppCommand::SelectOutputDevice(
                                                Some(dev.id.clone()),
                                            ));
                                        }
                                    }
                                });

                            ui.add_space(8.0);

                            let noise_mode = state.preferences.noise_suppression_mode;
                            let noise_selected_text = match noise_mode {
                                voxa_domain::NoiseSuppressionMode::Off => "Desligado",
                                voxa_domain::NoiseSuppressionMode::Standard => "Padrão",
                                voxa_domain::NoiseSuppressionMode::Strong => "Forte (recomendado)",
                            };
                            ComboBox::from_label("Supressor de Ruído (DSP)")
                                .selected_text(noise_selected_text)
                                .show_ui(ui, |ui| {
                                    for (mode, label) in [
                                        (voxa_domain::NoiseSuppressionMode::Off, "Desligado"),
                                        (voxa_domain::NoiseSuppressionMode::Standard, "Padrão"),
                                        (
                                            voxa_domain::NoiseSuppressionMode::Strong,
                                            "Forte (recomendado)",
                                        ),
                                    ] {
                                        if ui.selectable_label(noise_mode == mode, label).clicked()
                                        {
                                            controller
                                                .dispatch(AppCommand::SetNoiseSuppression(mode));
                                        }
                                    }
                                });
                        });

                        ui.add_space(12.0);

                        // Card 3: Servidor & Sessão
                        widgets::card_frame(palette).show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.label(
                                RichText::new("Servidor & Sessão")
                                    .size(15.0)
                                    .strong()
                                    .color(palette.text_primary),
                            );
                            ui.add_space(8.0);
                            ui.label(RichText::new("API URL").small().color(palette.text_muted));
                            ui.add_sized(
                                Vec2::new(ui.available_width().min(440.0), 32.0),
                                TextEdit::singleline(&mut local.api_url),
                            );
                            ui.add_space(6.0);
                            ui.label(
                                RichText::new("WebSocket URL")
                                    .small()
                                    .color(palette.text_muted),
                            );
                            ui.add_sized(
                                Vec2::new(ui.available_width().min(440.0), 32.0),
                                TextEdit::singleline(&mut local.ws_url),
                            );
                            ui.add_space(10.0);

                            ui.horizontal(|ui| {
                                if widgets::secondary_button(ui, palette, "Salvar servidor")
                                    .clicked()
                                {
                                    controller.dispatch(AppCommand::UpdateServerUrls {
                                        api_base_url: local.api_url.trim().to_string(),
                                        ws_base_url: local.ws_url.trim().to_string(),
                                    });
                                }
                                if widgets::secondary_button(ui, palette, "Verificar atualizações")
                                    .clicked()
                                {
                                    controller.dispatch(AppCommand::CheckClientVersion);
                                }
                                if widgets::danger_button(ui, palette, "Sair da conta").clicked() {
                                    controller.dispatch(AppCommand::Logout);
                                }
                            });

                            ui.add_space(8.0);
                            ui.label(
                                RichText::new(format!(
                                    "Versão do cliente: v{} (100% Rust)",
                                    env!("CARGO_PKG_VERSION")
                                ))
                                .size(11.5)
                                .color(palette.text_muted),
                            );
                        });
                    },
                );
            });
        });
}

#[allow(clippy::too_many_arguments)]
fn theme_preview_card(
    ui: &mut Ui,
    palette: &VoxaPalette,
    width: f32,
    title: &str,
    subtitle: &str,
    icon: VoxaIcon,
    preview: VoxaPalette,
    selected: bool,
) -> egui::Response {
    let border = if selected {
        Stroke::new(2.0_f32, palette.accent)
    } else {
        Stroke::new(1.0_f32, palette.border)
    };
    let fill = if selected {
        palette.accent_soft
    } else {
        palette.bg_control
    };

    Frame::new()
        .fill(fill)
        .stroke(border)
        .corner_radius(CornerRadius::same(RADIUS_SM))
        .inner_margin(Margin::same(10))
        .show(ui, |ui| {
            ui.vertical(|ui| {
                ui.set_width((width - 22.0).max(100.0));
                // Miniatura visual do tema
                let (preview_rect, _) =
                    ui.allocate_exact_size(Vec2::new(ui.available_width(), 36.0), Sense::hover());
                if ui.is_rect_visible(preview_rect) {
                    let p = ui.painter();
                    p.rect_filled(preview_rect, CornerRadius::same(8), preview.bg_canvas);
                    let side = egui::Rect::from_min_size(
                        preview_rect.min,
                        Vec2::new(preview_rect.width() * 0.30, preview_rect.height()),
                    );
                    p.rect_filled(side, CornerRadius::same(8), preview.bg_sidebar);
                    let pill = egui::Rect::from_min_size(
                        egui::pos2(
                            preview_rect.left() + preview_rect.width() * 0.38,
                            preview_rect.top() + 10.0,
                        ),
                        Vec2::new(preview_rect.width() * 0.45, 14.0),
                    );
                    p.rect_filled(pill, CornerRadius::same(7), preview.accent_solid);
                    p.rect_stroke(
                        preview_rect,
                        CornerRadius::same(8),
                        Stroke::new(1.0_f32, preview.border),
                        egui::StrokeKind::Inside,
                    );
                }
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    let (r, _) = ui.allocate_exact_size(Vec2::splat(15.0), Sense::hover());
                    paint_icon(
                        ui.painter(),
                        r,
                        icon,
                        if selected {
                            palette.accent_text
                        } else {
                            palette.text_secondary
                        },
                    );
                    ui.label(RichText::new(title).strong().color(palette.text_primary));
                    if selected {
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            let (ck, _) = ui.allocate_exact_size(Vec2::splat(14.0), Sense::hover());
                            paint_icon(ui.painter(), ck, VoxaIcon::Check, palette.accent);
                        });
                    }
                });
                ui.label(RichText::new(subtitle).size(11.5).color(palette.text_muted));
            });
        })
        .response
        .interact(Sense::click())
}
