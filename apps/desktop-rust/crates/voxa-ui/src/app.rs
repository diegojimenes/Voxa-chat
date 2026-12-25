use std::time::Duration;

use egui::{
    Align, Color32, CornerRadius, Frame, Label, Layout, Margin, RichText, Sense, Stroke, Vec2,
};
use voxa_application::{ActiveSection, AppCommand, AppState, VoxaAppController};
use voxa_domain::VOICE_MAX_PARTICIPANTS;

use crate::helpers::{avatar_color, initials_of};
use crate::icons::{self, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{apply_theme, VoxaPalette, RADIUS_LG, RADIUS_PILL, RADIUS_SM};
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
    media_cache: RemoteImageCache,
    auth_state: AuthViewState,
    spaces_state: SpacesViewState,
    dms_state: DmsViewState,
    feed_state: FeedViewState,
    connections_state: ConnectionsViewState,
    profile_settings_state: ProfileSettingsState,
    update_banner_dismissed: bool,
}

impl VoxaDesktopApp {
    pub fn new(controller: VoxaAppController, runtime: tokio::runtime::Handle) -> Self {
        Self {
            controller,
            media_cache: RemoteImageCache::new(runtime),
            auth_state: AuthViewState::default(),
            spaces_state: SpacesViewState::default(),
            dms_state: DmsViewState::default(),
            feed_state: FeedViewState::default(),
            connections_state: ConnectionsViewState::default(),
            profile_settings_state: ProfileSettingsState::default(),
            update_banner_dismissed: false,
        }
    }

    fn render_topbar(&mut self, ctx: &egui::Context, palette: &VoxaPalette, state: &AppState) {
        egui::TopBottomPanel::top("voxa_topnav")
            .min_height(56.0)
            .show_separator_line(false)
            .frame(
                Frame::new()
                    .fill(palette.bg_canvas)
                    .inner_margin(Margin {
                        left: 12,
                        right: 12,
                        top: 8,
                        bottom: 4,
                    }),
            )
            .show(ctx, |ui| {
                Frame::new()
                    .fill(palette.bg_surface)
                    .stroke(Stroke::new(1.0_f32, palette.border))
                    .corner_radius(CornerRadius::same(RADIUS_LG))
                    .inner_margin(Margin::symmetric(14, 6))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.horizontal(|ui| {
                            widgets::voxa_brand_mark(ui, palette, 26.0);
                            ui.add_space(2.0);
                            ui.label(
                                RichText::new("Voxa")
                                    .size(16.0)
                                    .strong()
                                    .color(palette.text_primary),
                            );
                            ui.add_space(12.0);

                            let pending_connections = state.connections.incoming_pending.len();
                            Frame::new()
                                .fill(palette.bg_control)
                                .corner_radius(CornerRadius::same(RADIUS_PILL))
                                .inner_margin(Margin::same(3))
                                .show(ui, |ui| {
                                    ui.spacing_mut().item_spacing.x = 2.0;
                                    let nav_items = [
                                        (ActiveSection::Feed, "Feed", 0usize),
                                        (ActiveSection::Spaces, "Espaços", 0usize),
                                        (ActiveSection::DirectMessages, "DMs", 0usize),
                                        (
                                            ActiveSection::Connections,
                                            "Conexões",
                                            pending_connections,
                                        ),
                                        (ActiveSection::Profile, "Perfil", 0usize),
                                        (ActiveSection::Settings, "Configurações", 0usize),
                                    ];
                                    for (sec, label, badge_count) in nav_items {
                                        let active = state.active_section == sec;
                                        let pill_bg = if active {
                                            if palette.dark_mode {
                                                palette.bg_control_active
                                            } else {
                                                palette.bg_surface
                                            }
                                        } else {
                                            Color32::TRANSPARENT
                                        };
                                        let pill_stroke = if active {
                                            Stroke::new(1.0_f32, palette.border)
                                        } else {
                                            Stroke::NONE
                                        };
                                        let text_color = if active {
                                            palette.text_primary
                                        } else {
                                            palette.text_secondary
                                        };

                                        let resp = ui
                                            .scope(|ui| {
                                                let v = ui.visuals_mut();
                                                v.widgets.inactive.weak_bg_fill = pill_bg;
                                                v.widgets.inactive.bg_fill = pill_bg;
                                                v.widgets.inactive.bg_stroke = pill_stroke;
                                                v.widgets.hovered.weak_bg_fill = if active {
                                                    pill_bg
                                                } else {
                                                    palette.bg_control_hover
                                                };
                                                v.widgets.hovered.bg_fill =
                                                    v.widgets.hovered.weak_bg_fill;
                                                v.widgets.hovered.bg_stroke = pill_stroke;

                                                let text = if badge_count > 0 {
                                                    format!("{label} ({badge_count})")
                                                } else {
                                                    label.to_string()
                                                };
                                                let rt = if active {
                                                    RichText::new(text)
                                                        .size(12.5)
                                                        .strong()
                                                        .color(text_color)
                                                } else {
                                                    RichText::new(text)
                                                        .size(12.5)
                                                        .color(text_color)
                                                };
                                                ui.add(
                                                    egui::Button::new(rt)
                                                        .corner_radius(CornerRadius::same(
                                                            RADIUS_PILL,
                                                        ))
                                                        .min_size(Vec2::new(0.0, 28.0)),
                                                )
                                            })
                                            .inner;

                                        if resp.clicked() {
                                            self.controller
                                                .dispatch(AppCommand::SelectSection(sec));
                                        }
                                    }
                                });

                            widgets::row_rtl(ui, |ui| {
                                if let Some(user) = &state.current_user {
                                    let chip = Frame::new()
                                        .fill(palette.bg_control)
                                        .stroke(Stroke::new(1.0_f32, palette.border))
                                        .corner_radius(CornerRadius::same(RADIUS_PILL))
                                        .inner_margin(Margin {
                                            left: 5,
                                            right: 10,
                                            top: 3,
                                            bottom: 3,
                                        })
                                        .show(ui, |ui| {
                                            ui.horizontal(|ui| {
                                                ui.spacing_mut().item_spacing.x = 6.0;
                                                self.media_cache.show_avatar(
                                                    ui,
                                                    palette,
                                                    user.avatar_url.as_deref(),
                                                    &initials_of(&user.display_name),
                                                    avatar_color(&user.id),
                                                    22.0,
                                                    &state.preferences.api_base_url,
                                                    state.access_token.as_deref(),
                                                );
                                                ui.add_sized(
                                                    Vec2::new(
                                                        ui.available_width().clamp(40.0, 120.0),
                                                        18.0,
                                                    ),
                                                    Label::new(
                                                        RichText::new(&user.display_name)
                                                            .size(12.5)
                                                            .strong()
                                                            .color(palette.text_primary),
                                                    )
                                                    .truncate(),
                                                );
                                                let (dot_color, status_tip) =
                                                    if state.realtime_connected {
                                                        (palette.success, "Online")
                                                    } else {
                                                        (palette.warning, "Reconectando...")
                                                    };
                                                let (dot_rect, dot_resp) = ui.allocate_exact_size(
                                                    Vec2::splat(8.0),
                                                    Sense::hover(),
                                                );
                                                ui.painter().circle_filled(
                                                    dot_rect.center(),
                                                    3.5,
                                                    dot_color,
                                                );
                                                dot_resp.on_hover_text(status_tip);
                                            });
                                        })
                                        .response
                                        .interact(Sense::click())
                                        .on_hover_text("Abrir perfil");

                                    if chip.clicked() {
                                        self.controller.dispatch(AppCommand::SelectSection(
                                            ActiveSection::Profile,
                                        ));
                                    }
                                }

                                let theme_icon = if state.preferences.dark_mode {
                                    VoxaIcon::Sun
                                } else {
                                    VoxaIcon::Moon
                                };
                                let theme_tip = if state.preferences.dark_mode {
                                    "Mudar para Light Glass"
                                } else {
                                    "Mudar para Dark Glass"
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
                                    theme_tip,
                                )
                                .clicked()
                                {
                                    self.controller.dispatch(AppCommand::ToggleDarkMode);
                                }
                            });
                        });
                    });
            });
    }

    fn render_banners(&mut self, ctx: &egui::Context, palette: &VoxaPalette, state: &AppState) {
        let show_update = state.update_available && !self.update_banner_dismissed;
        if !show_update && state.error_banner.is_none() {
            return;
        }

        egui::TopBottomPanel::top("voxa_banners")
            .show_separator_line(false)
            .frame(
                Frame::new()
                    .fill(palette.bg_canvas)
                    .inner_margin(Margin::symmetric(12, 3)),
            )
            .show(ctx, |ui| {
                if show_update {
                    let ver = state
                        .client_version_info
                        .as_ref()
                        .and_then(|v| v.required_version.as_deref())
                        .unwrap_or("nova");
                    let border = Color32::from_rgba_unmultiplied(
                        palette.warning.r(),
                        palette.warning.g(),
                        palette.warning.b(),
                        105,
                    );
                    Frame::new()
                        .fill(palette.warning_bg)
                        .stroke(Stroke::new(1.0_f32, border))
                        .corner_radius(CornerRadius::same(RADIUS_SM))
                        .inner_margin(Margin::symmetric(12, 6))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            widgets::row_rtl(ui, |ui| {
                                if !state.update_blocking
                                    && icons::icon_button(
                                        ui,
                                        palette,
                                        VoxaIcon::Close,
                                        24.0,
                                        "Dispensar nesta sessão",
                                        false,
                                    )
                                    .clicked()
                                {
                                    self.update_banner_dismissed = true;
                                }
                                if let Some(url) = state
                                    .client_version_info
                                    .as_ref()
                                    .and_then(|v| v.download_url.as_ref())
                                {
                                    if widgets::primary_button(ui, palette, "Baixar").clicked() {
                                        let _ = open::that(url);
                                    }
                                }
                                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                    widgets::status_badge(
                                        ui,
                                        "Atualização",
                                        palette.warning,
                                        Color32::from_rgba_unmultiplied(
                                            palette.warning.r(),
                                            palette.warning.g(),
                                            palette.warning.b(),
                                            30,
                                        ),
                                    );
                                    ui.add(
                                        Label::new(
                                            RichText::new(format!(
                                                "Nova versão do Voxa disponível ({ver})."
                                            ))
                                            .color(palette.text_primary),
                                        )
                                        .truncate(),
                                    );
                                });
                            });
                        });
                }

                if let Some(err) = &state.error_banner {
                    if show_update {
                        ui.add_space(4.0);
                    }
                    let border = Color32::from_rgba_unmultiplied(
                        palette.danger.r(),
                        palette.danger.g(),
                        palette.danger.b(),
                        100,
                    );
                    Frame::new()
                        .fill(palette.danger_bg)
                        .stroke(Stroke::new(1.0_f32, border))
                        .corner_radius(CornerRadius::same(RADIUS_SM))
                        .inner_margin(Margin::symmetric(12, 6))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            widgets::row_rtl(ui, |ui| {
                                if icons::icon_button(
                                    ui,
                                    palette,
                                    VoxaIcon::Close,
                                    24.0,
                                    "Fechar erro",
                                    false,
                                )
                                .clicked()
                                {
                                    self.controller.dispatch(AppCommand::DismissError);
                                }
                                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                    widgets::status_badge(
                                        ui,
                                        "Erro",
                                        palette.danger,
                                        Color32::from_rgba_unmultiplied(
                                            palette.danger.r(),
                                            palette.danger.g(),
                                            palette.danger.b(),
                                            30,
                                        ),
                                    );
                                    ui.add(
                                        Label::new(RichText::new(err).color(palette.danger))
                                            .truncate(),
                                    );
                                });
                            });
                        });
                }
            });
    }

    fn render_voice_dock(&mut self, ctx: &egui::Context, palette: &VoxaPalette, state: &AppState) {
        let Some(active_voice_id) = &state.active_voice_channel_id else {
            return;
        };
        let channel = state.channels.iter().find(|c| &c.id == active_voice_id);
        let room_name = channel.map(|c| c.name.as_str()).unwrap_or("Sala de Voz");
        let max_p = channel
            .and_then(|c| c.max_participants)
            .unwrap_or(VOICE_MAX_PARTICIPANTS);
        let count = state
            .voice_room(active_voice_id)
            .map(|r| r.participants.len() as u32)
            .unwrap_or(1);

        let border = Color32::from_rgba_unmultiplied(
            palette.success.r(),
            palette.success.g(),
            palette.success.b(),
            115,
        );

        egui::TopBottomPanel::bottom("voxa_voice_bar")
            .exact_height(52.0)
            .show_separator_line(false)
            .frame(
                Frame::new()
                    .fill(palette.bg_surface)
                    .stroke(Stroke::new(1.0_f32, border))
                    .inner_margin(Margin::symmetric(16, 8)),
            )
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    let (dot_rect, _) = ui.allocate_exact_size(Vec2::splat(10.0), Sense::hover());
                    ui.painter()
                        .circle_filled(dot_rect.center(), 4.5, palette.success);
                    ui.label(
                        RichText::new(room_name)
                            .size(13.5)
                            .strong()
                            .color(palette.text_primary),
                    );
                    widgets::status_badge(
                        ui,
                        &format!("{count}/{max_p}"),
                        palette.success,
                        palette.success_bg,
                    );

                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if widgets::danger_solid_pill(ui, palette, "Sair").clicked() {
                            self.controller.dispatch(AppCommand::LeaveVoiceRoom);
                        }

                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::Music,
                            Vec2::splat(34.0),
                            palette.text_secondary,
                            palette.bg_control,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            "Voxa Música",
                        )
                        .clicked()
                        {
                            self.spaces_state.show_voice_stage = true;
                            self.controller
                                .dispatch(AppCommand::SelectSection(ActiveSection::Spaces));
                        }

                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::Soundpad,
                            Vec2::splat(34.0),
                            palette.text_secondary,
                            palette.bg_control,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            "Soundpad",
                        )
                        .clicked()
                        {
                            self.spaces_state.show_voice_stage = true;
                            self.controller
                                .dispatch(AppCommand::SelectSection(ActiveSection::Spaces));
                        }

                        let (deaf_icon, deaf_fg, deaf_bg, deaf_tip) = if state.deafened {
                            (
                                VoxaIcon::HeadphonesOff,
                                palette.danger,
                                palette.danger_bg,
                                "Reativar áudio",
                            )
                        } else {
                            (
                                VoxaIcon::Headphones,
                                palette.text_primary,
                                palette.bg_control,
                                "Silenciar áudio",
                            )
                        };
                        if icons::icon_button_styled(
                            ui,
                            deaf_icon,
                            Vec2::splat(34.0),
                            deaf_fg,
                            deaf_bg,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            deaf_tip,
                        )
                        .clicked()
                        {
                            self.controller.dispatch(AppCommand::ToggleDeafen);
                        }

                        let (mic_icon, mic_fg, mic_bg, mic_tip) = if state.muted {
                            (
                                VoxaIcon::MicOff,
                                palette.danger,
                                palette.danger_bg,
                                "Ativar microfone",
                            )
                        } else {
                            (
                                VoxaIcon::Mic,
                                palette.text_primary,
                                palette.bg_control,
                                "Mutar microfone",
                            )
                        };
                        if icons::icon_button_styled(
                            ui,
                            mic_icon,
                            Vec2::splat(34.0),
                            mic_fg,
                            mic_bg,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            mic_tip,
                        )
                        .clicked()
                        {
                            self.controller.dispatch(AppCommand::ToggleMute);
                        }
                    });
                });
            });
    }
}

impl eframe::App for VoxaDesktopApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        let state = self.controller.snapshot();
        let palette = apply_theme(ctx, state.preferences.dark_mode);

        ctx.request_repaint_after(Duration::from_millis(120));

        if !state.is_authenticated {
            egui::CentralPanel::default()
                .frame(Frame::new().fill(palette.bg_canvas))
                .show(ctx, |ui| {
                    render_auth_view(ui, &palette, &state, &self.controller, &mut self.auth_state);
                });
            return;
        }

        self.render_topbar(ctx, &palette, &state);
        self.render_voice_dock(ctx, &palette, &state);
        self.render_banners(ctx, &palette, &state);

        egui::CentralPanel::default()
            .frame(Frame::new().fill(palette.bg_canvas).inner_margin(0.0))
            .show(ctx, |ui| match state.active_section {
                ActiveSection::Spaces => {
                    render_spaces_view(
                        ctx,
                        ui,
                        &palette,
                        &state,
                        &self.controller,
                        &self.media_cache,
                        &mut self.spaces_state,
                    );
                }
                ActiveSection::DirectMessages => {
                    render_dms_view(
                        ui,
                        &palette,
                        &state,
                        &self.controller,
                        &self.media_cache,
                        &mut self.dms_state,
                    );
                }
                ActiveSection::Feed => {
                    Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_feed_view(
                            ui,
                            &palette,
                            &state,
                            &self.controller,
                            &self.media_cache,
                            &mut self.feed_state,
                        );
                    });
                }
                ActiveSection::Connections => {
                    Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_connections_view(
                            ui,
                            &palette,
                            &state,
                            &self.controller,
                            &self.media_cache,
                            &mut self.connections_state,
                        );
                    });
                }
                ActiveSection::Profile => {
                    Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_profile_view(
                            ui,
                            &palette,
                            &state,
                            &self.controller,
                            &self.media_cache,
                            &mut self.profile_settings_state,
                        );
                    });
                }
                ActiveSection::Settings => {
                    Frame::new().inner_margin(16.0).show(ui, |ui| {
                        render_settings_view(
                            ui,
                            &palette,
                            &state,
                            &self.controller,
                            &mut self.profile_settings_state,
                        );
                    });
                }
            });
    }
}