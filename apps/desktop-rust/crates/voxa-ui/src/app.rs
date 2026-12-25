use std::time::Duration;

use egui::{Align, Layout, RichText};
use voxa_application::{ActiveSection, AppCommand, VoxaAppController};

use crate::theme::apply_theme;
use crate::views::{
    auth::{render_auth_view, AuthViewState},
    connections::{render_connections_view, ConnectionsViewState},
    dms::{render_dms_view, DmsViewState},
    feed::{render_feed_view, FeedViewState},
    profile_settings::{render_profile_view, render_settings_view, ProfileSettingsState},
    spaces::{render_spaces_view, SpacesViewState},
};
use crate::widgets;

pub struct VoxaDesktopApp {
    controller: VoxaAppController,
    auth_state: AuthViewState,
    spaces_state: SpacesViewState,
    dms_state: DmsViewState,
    feed_state: FeedViewState,
    connections_state: ConnectionsViewState,
    profile_settings_state: ProfileSettingsState,
}

impl VoxaDesktopApp {
    pub fn new(controller: VoxaAppController) -> Self {
        Self {
            controller,
            auth_state: AuthViewState::default(),
            spaces_state: SpacesViewState::default(),
            dms_state: DmsViewState::default(),
            feed_state: FeedViewState::default(),
            connections_state: ConnectionsViewState::default(),
            profile_settings_state: ProfileSettingsState::default(),
        }
    }
}

impl eframe::App for VoxaDesktopApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let state = self.controller.snapshot();
        let palette = apply_theme(ctx, state.preferences.dark_mode);

        // Mantém a UI reativa a eventos em tempo real (Socket.IO, voz, música).
        ctx.request_repaint_after(Duration::from_millis(120));

        if !state.is_authenticated {
            egui::CentralPanel::default()
                .frame(egui::Frame::new().fill(palette.bg_canvas))
                .show(ctx, |ui| {
                    render_auth_view(ui, &palette, &state, &self.controller, &mut self.auth_state);
                });
            return;
        }

        // Top Navigation Bar
        egui::TopBottomPanel::top("voxa_top_bar")
            .frame(
                egui::Frame::new()
                    .fill(palette.bg_surface)
                    .stroke(egui::Stroke::new(1.0_f32, palette.border))
                    .inner_margin(egui::Margin::symmetric(12, 8)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new("VOXA").size(16.0).strong().color(palette.accent));
                    ui.separator();

                    let nav_items = [
                        (ActiveSection::Spaces, "Espaços"),
                        (ActiveSection::DirectMessages, "DMs"),
                        (ActiveSection::Feed, "Feed"),
                        (ActiveSection::Connections, "Conexões"),
                        (ActiveSection::Profile, "Perfil"),
                        (ActiveSection::Settings, "Configurações"),
                    ];
                    for (sec, label) in nav_items {
                        if ui.selectable_label(state.active_section == sec, label).clicked() {
                            self.controller.dispatch(AppCommand::SelectSection(sec));
                        }
                    }

                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let (rt_lbl, fg, bg) = if state.realtime_connected {
                            ("Online", palette.success, palette.success_bg)
                        } else {
                            ("Reconectando", palette.warning, palette.warning_bg)
                        };
                        widgets::status_badge(ui, rt_lbl, fg, bg);

                        if let Some(user) = &state.current_user {
                            ui.label(RichText::new(&user.display_name).small().color(palette.text_secondary));
                        }
                    });
                });
            });

        // Bottom Active Voice Mini-Bar (quando conectado em uma sala de voz)
        if let Some(active_voice_id) = &state.active_voice_channel_id {
            let room_name = state
                .channels
                .iter()
                .find(|c| &c.id == active_voice_id)
                .map(|c| c.name.as_str())
                .unwrap_or("Sala de Voz");
            egui::TopBottomPanel::bottom("voxa_voice_bar")
                .frame(
                    egui::Frame::new()
                        .fill(palette.success_bg)
                        .stroke(egui::Stroke::new(1.0_f32, palette.success))
                        .inner_margin(egui::Margin::symmetric(12, 6)),
                )
                .show(ctx, |ui| {
                    ui.horizontal(|ui| {
                        ui.label(RichText::new(format!("🔊 Conectado em {room_name}")).strong().color(palette.success));
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::danger_button(ui, &palette, "Sair da voz").clicked() {
                                self.controller.dispatch(AppCommand::LeaveVoiceRoom);
                            }
                            let deaf_lbl = if state.deafened { "🔕" } else { "🎧" };
                            if widgets::secondary_button(ui, &palette, deaf_lbl).clicked() {
                                self.controller.dispatch(AppCommand::ToggleDeafen);
                            }
                            let mute_lbl = if state.muted { "🔇" } else { "🎙" };
                            if widgets::secondary_button(ui, &palette, mute_lbl).clicked() {
                                self.controller.dispatch(AppCommand::ToggleMute);
                            }
                        });
                    });
                });
        }

        // Banners de atualização / erro / status
        if state.update_available || state.error_banner.is_some() || state.status_banner.is_some() {
            egui::TopBottomPanel::top("voxa_banners")
                .frame(egui::Frame::new().fill(palette.bg_canvas).inner_margin(egui::Margin::symmetric(12, 4)))
                .show(ctx, |ui| {
                    if state.update_available {
                        ui.horizontal(|ui| {
                            let ver = state
                                .client_version_info
                                .as_ref()
                                .and_then(|v| v.required_version.as_deref())
                                .unwrap_or("nova");
                            widgets::alert_banner(ui, &palette, &format!("Nova versão do Voxa disponível ({ver})."), false);
                            if let Some(url) = state.client_version_info.as_ref().and_then(|v| v.download_url.as_ref()) {
                                if widgets::primary_button(ui, &palette, "Baixar").clicked() {
                                    let _ = open::that(url);
                                }
                            }
                        });
                    }
                    if let Some(err) = &state.error_banner {
                        ui.horizontal(|ui| {
                            widgets::alert_banner(ui, &palette, err, true);
                            if ui.small_button("Fechar").clicked() {
                                self.controller.dispatch(AppCommand::DismissError);
                            }
                        });
                    }
                });
        }

        // Main Area
        egui::CentralPanel::default()
            .frame(egui::Frame::new().fill(palette.bg_canvas).inner_margin(0.0))
            .show(ctx, |ui| match state.active_section {
                ActiveSection::Spaces => {
                    render_spaces_view(ctx, ui, &palette, &state, &self.controller, &mut self.spaces_state);
                }
                ActiveSection::DirectMessages => {
                    render_dms_view(ui, &palette, &state, &self.controller, &mut self.dms_state);
                }
                ActiveSection::Feed => {
                    egui::Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_feed_view(ui, &palette, &state, &self.controller, &mut self.feed_state);
                    });
                }
                ActiveSection::Connections => {
                    egui::Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_connections_view(ui, &palette, &state, &self.controller, &mut self.connections_state);
                    });
                }
                ActiveSection::Profile => {
                    egui::Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_profile_view(ui, &palette, &state, &self.controller, &mut self.profile_settings_state);
                    });
                }
                ActiveSection::Settings => {
                    egui::Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_settings_view(ui, &palette, &state, &self.controller, &mut self.profile_settings_state);
                    });
                }
            });
    }
}

