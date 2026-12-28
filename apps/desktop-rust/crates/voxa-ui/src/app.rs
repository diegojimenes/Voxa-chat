use std::time::Duration;

use egui::{
    Align, Align2, Color32, CornerRadius, Frame, Id, Label, Layout, Margin, Order, Pos2, Rect,
    RichText, Sense, Stroke, Vec2,
};
use voxa_application::{ActiveSection, AppCommand, AppState, VoxaAppController};
use voxa_domain::{MusicStatus, VOICE_MAX_PARTICIPANTS};

use crate::helpers::{avatar_color, initials_of};
use crate::icons::{self, paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{apply_theme, VoxaPalette, RADIUS_LG, RADIUS_MD, RADIUS_PILL, RADIUS_SM};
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
    show_soundpad_popover: bool,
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
            show_soundpad_popover: false,
        }
    }

    fn render_topbar(&mut self, ui: &mut egui::Ui, palette: &VoxaPalette, state: &AppState) {
        egui::Panel::top("voxa_topnav")
            .min_size(56.0)
            .show_separator_line(false)
            .frame(Frame::new().fill(palette.bg_canvas).inner_margin(Margin {
                left: 12,
                right: 12,
                top: 8,
                bottom: 4,
            }))
            .show(ui, |ui| {
                Frame::new()
                    .fill(palette.bg_surface)
                    .stroke(Stroke::new(1.0_f32, palette.border))
                    .corner_radius(CornerRadius::same(RADIUS_LG))
                    .inner_margin(Margin::symmetric(14, 6))
                    .show(ui, |ui| {
                        let bar_w = ui.available_width();
                        let (bar_rect, _) =
                            ui.allocate_exact_size(Vec2::new(bar_w, 34.0), Sense::hover());

                        // Esquerda: Marca [V] Voxa
                        let left_rect = Rect::from_min_max(
                            bar_rect.min,
                            Pos2::new(bar_rect.left() + 140.0, bar_rect.bottom()),
                        );
                        let mut left_ui = ui.new_child(
                            egui::UiBuilder::new()
                                .max_rect(left_rect)
                                .layout(Layout::left_to_right(Align::Center)),
                        );
                        widgets::voxa_brand_mark(&mut left_ui, palette, 26.0);
                        left_ui.add_space(2.0);
                        left_ui.label(
                            RichText::new("Voxa")
                                .size(16.0)
                                .strong()
                                .color(palette.text_primary),
                        );

                        // Centro (centralizado na barra): Pílula segmentada com 3 abas (Feed | Espaços | Mensagens)
                        let center_w = 276.0_f32.min((bar_w - 340.0).max(200.0));
                        let center_rect =
                            Rect::from_center_size(bar_rect.center(), Vec2::new(center_w, 34.0));
                        let mut center_ui =
                            ui.new_child(egui::UiBuilder::new().max_rect(center_rect).layout(
                                Layout::centered_and_justified(egui::Direction::LeftToRight),
                            ));
                        center_ui.horizontal(|ui| {
                            Frame::new()
                                .fill(palette.bg_control)
                                .stroke(Stroke::new(1.0_f32, palette.border))
                                .corner_radius(CornerRadius::same(RADIUS_PILL))
                                .inner_margin(Margin::same(3))
                                .show(ui, |ui| {
                                    ui.spacing_mut().item_spacing.x = 2.0;
                                    let nav_items = [
                                        (ActiveSection::Feed, "Feed"),
                                        (ActiveSection::Spaces, "Espaços"),
                                        (ActiveSection::DirectMessages, "Mensagens"),
                                    ];
                                    for (sec, label) in nav_items {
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

                                                let rt = if active {
                                                    RichText::new(label)
                                                        .size(12.5)
                                                        .strong()
                                                        .color(text_color)
                                                } else {
                                                    RichText::new(label)
                                                        .size(12.5)
                                                        .color(text_color)
                                                };
                                                ui.add(
                                                    egui::Button::new(rt)
                                                        .corner_radius(CornerRadius::same(
                                                            RADIUS_PILL,
                                                        ))
                                                        .min_size(Vec2::new(72.0, 26.0)),
                                                )
                                            })
                                            .inner;

                                        if resp.clicked() {
                                            self.controller
                                                .dispatch(AppCommand::SelectSection(sec));
                                        }
                                    }
                                });
                        });

                        // Direita: Tema, Configurações, Conexões, Pílula do Usuário, Sair
                        let right_rect = Rect::from_min_max(
                            Pos2::new(center_rect.right() + 8.0, bar_rect.top()),
                            bar_rect.max,
                        );
                        let mut right_ui = ui.new_child(
                            egui::UiBuilder::new()
                                .max_rect(right_rect)
                                .layout(Layout::right_to_left(Align::Center)),
                        );
                        right_ui.spacing_mut().item_spacing.x = 6.0;

                        if icons::icon_button_styled(
                            &mut right_ui,
                            VoxaIcon::Logout,
                            Vec2::splat(30.0),
                            palette.text_secondary,
                            Color32::TRANSPARENT,
                            palette.danger_bg,
                            None,
                            CornerRadius::same(RADIUS_PILL),
                            "Sair da conta",
                        )
                        .clicked()
                        {
                            self.show_soundpad_popover = false;
                            self.controller.dispatch(AppCommand::Logout);
                        }

                        let pending_connections = state.connections.incoming_pending.len();
                        let conn_active = state.active_section == ActiveSection::Connections;
                        let conn_tip = if pending_connections > 0 {
                            format!("Conexões ({pending_connections} pendentes)")
                        } else {
                            "Conexões".to_string()
                        };
                        let conn_resp = icons::icon_button_styled(
                            &mut right_ui,
                            VoxaIcon::Users,
                            Vec2::splat(30.0),
                            if conn_active {
                                palette.accent_text
                            } else {
                                palette.text_secondary
                            },
                            if conn_active {
                                palette.accent_soft
                            } else {
                                Color32::TRANSPARENT
                            },
                            palette.bg_control_hover,
                            if conn_active {
                                Some(palette.accent)
                            } else {
                                None
                            },
                            CornerRadius::same(RADIUS_PILL),
                            &conn_tip,
                        );
                        if pending_connections > 0 {
                            let dot_pos =
                                Pos2::new(conn_resp.rect.right() - 5.0, conn_resp.rect.top() + 5.0);
                            right_ui
                                .painter()
                                .circle_filled(dot_pos, 4.0, palette.danger);
                        }
                        if conn_resp.clicked() {
                            self.controller
                                .dispatch(AppCommand::SelectSection(ActiveSection::Connections));
                        }

                        if let Some(user) = &state.current_user {
                            let profile_active = state.active_section == ActiveSection::Profile;
                            let chip = Frame::new()
                                .fill(if profile_active {
                                    palette.accent_soft
                                } else {
                                    palette.bg_control
                                })
                                .stroke(Stroke::new(
                                    1.0_f32,
                                    if profile_active {
                                        palette.accent
                                    } else {
                                        palette.border
                                    },
                                ))
                                .corner_radius(CornerRadius::same(RADIUS_PILL))
                                .inner_margin(Margin {
                                    left: 4,
                                    right: 10,
                                    top: 3,
                                    bottom: 3,
                                })
                                .show(&mut right_ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.spacing_mut().item_spacing.x = 6.0;
                                        let av = self.media_cache.show_avatar(
                                            ui,
                                            palette,
                                            user.avatar_url.as_deref(),
                                            &initials_of(&user.display_name),
                                            avatar_color(&user.id),
                                            22.0,
                                            &state.preferences.api_base_url,
                                            state.access_token.as_deref(),
                                        );
                                        let dot_color = if state.realtime_connected {
                                            palette.success
                                        } else {
                                            palette.warning
                                        };
                                        ui.painter().circle_filled(
                                            Pos2::new(
                                                av.rect.right() - 2.0,
                                                av.rect.bottom() - 2.0,
                                            ),
                                            3.5,
                                            dot_color,
                                        );
                                        ui.add_sized(
                                            Vec2::new(
                                                ui.available_width().clamp(40.0, 118.0),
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
                                    });
                                })
                                .response
                                .interact(Sense::click())
                                .on_hover_text("Abrir perfil");

                            if chip.clicked() {
                                self.controller
                                    .dispatch(AppCommand::SelectSection(ActiveSection::Profile));
                            }
                        }

                        let settings_active = state.active_section == ActiveSection::Settings;
                        if icons::icon_button_styled(
                            &mut right_ui,
                            VoxaIcon::Settings,
                            Vec2::splat(30.0),
                            if settings_active {
                                palette.accent_text
                            } else {
                                palette.text_secondary
                            },
                            if settings_active {
                                palette.accent_soft
                            } else {
                                Color32::TRANSPARENT
                            },
                            palette.bg_control_hover,
                            if settings_active {
                                Some(palette.accent)
                            } else {
                                None
                            },
                            CornerRadius::same(RADIUS_PILL),
                            "Configurações",
                        )
                        .clicked()
                        {
                            self.controller
                                .dispatch(AppCommand::SelectSection(ActiveSection::Settings));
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
                            &mut right_ui,
                            theme_icon,
                            Vec2::splat(30.0),
                            palette.text_secondary,
                            Color32::TRANSPARENT,
                            palette.bg_control_hover,
                            None,
                            CornerRadius::same(RADIUS_PILL),
                            theme_tip,
                        )
                        .clicked()
                        {
                            self.controller.dispatch(AppCommand::ToggleDarkMode);
                        }
                    });
            });
    }

    fn render_banners(&mut self, ui: &mut egui::Ui, palette: &VoxaPalette, state: &AppState) {
        let show_update = state.update_available && !self.update_banner_dismissed;
        if !show_update && state.error_banner.is_none() {
            return;
        }

        egui::Panel::top("voxa_banners")
            .show_separator_line(false)
            .frame(
                Frame::new()
                    .fill(palette.bg_canvas)
                    .inner_margin(Margin::symmetric(12, 3)),
            )
            .show(ui, |ui| {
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

    fn render_voice_floating_pill(
        &mut self,
        ctx: &egui::Context,
        palette: &VoxaPalette,
        state: &AppState,
    ) {
        let Some(active_voice_id) = &state.active_voice_channel_id else {
            self.show_soundpad_popover = false;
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

        // Popover flutuante do Soundpad acima da pílula de voz
        if self.show_soundpad_popover {
            egui::Area::new(Id::unique("voxa_soundpad_popover"))
                .anchor(Align2::CENTER_BOTTOM, Vec2::new(0.0, -72.0))
                .order(Order::Foreground)
                .show(ctx, |ui| {
                    Frame::new()
                        .fill(palette.bg_surface)
                        .stroke(Stroke::new(1.0_f32, palette.border_strong))
                        .corner_radius(CornerRadius::same(RADIUS_MD))
                        .shadow(palette.card_shadow())
                        .inner_margin(Margin::same(14))
                        .show(ui, |ui| {
                            ui.set_width(340.0);
                            widgets::row_rtl(ui, |ui| {
                                if icons::icon_button(
                                    ui,
                                    palette,
                                    VoxaIcon::Close,
                                    24.0,
                                    "Fechar Soundpad",
                                    false,
                                )
                                .clicked()
                                {
                                    self.show_soundpad_popover = false;
                                }
                                if icons::icon_button(
                                    ui,
                                    palette,
                                    VoxaIcon::Refresh,
                                    24.0,
                                    "Atualizar sons",
                                    false,
                                )
                                .clicked()
                                {
                                    self.controller.dispatch(AppCommand::LoadSoundpad);
                                }
                                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                    let (r, _) =
                                        ui.allocate_exact_size(Vec2::splat(16.0), Sense::hover());
                                    paint_icon(ui.painter(), r, VoxaIcon::Soundpad, palette.accent);
                                    ui.label(
                                        RichText::new("Soundpad")
                                            .size(14.0)
                                            .strong()
                                            .color(palette.text_primary),
                                    );
                                });
                            });

                            ui.add_space(8.0);
                            if state.soundpad_sounds.is_empty() {
                                ui.label(
                                    RichText::new("Clique em atualizar para carregar os sons.")
                                        .size(12.0)
                                        .color(palette.text_muted),
                                );
                            } else {
                                let pad_w = 162.0;
                                egui::ScrollArea::vertical()
                                    .max_height(210.0)
                                    .show(ui, |ui| {
                                        egui::Grid::new("voxa_soundpad_popover_grid")
                                            .num_columns(2)
                                            .spacing(Vec2::splat(8.0))
                                            .show(ui, |ui| {
                                                for (idx, sound) in
                                                    state.soundpad_sounds.iter().enumerate()
                                                {
                                                    let label = match &sound.emoji {
                                                        Some(e) => format!("{e} {}", sound.label),
                                                        None => sound.label.clone(),
                                                    };
                                                    let btn = ui
                                                        .scope(|ui| {
                                                            let v = ui.visuals_mut();
                                                            v.widgets.inactive.weak_bg_fill =
                                                                palette.bg_control;
                                                            v.widgets.inactive.bg_fill =
                                                                palette.bg_control;
                                                            v.widgets.inactive.bg_stroke =
                                                                Stroke::new(
                                                                    1.0_f32,
                                                                    palette.border,
                                                                );
                                                            v.widgets.hovered.weak_bg_fill =
                                                                palette.bg_control_hover;
                                                            v.widgets.hovered.bg_fill =
                                                                palette.bg_control_hover;
                                                            v.widgets.hovered.bg_stroke =
                                                                Stroke::new(
                                                                    1.0_f32,
                                                                    palette.accent,
                                                                );

                                                            ui.add_sized(
                                                                Vec2::new(pad_w, 34.0),
                                                                egui::Button::new(
                                                                    RichText::new(&label)
                                                                        .size(12.5)
                                                                        .color(
                                                                            palette.text_primary,
                                                                        ),
                                                                )
                                                                .corner_radius(CornerRadius::same(
                                                                    RADIUS_SM,
                                                                ))
                                                                .truncate(),
                                                            )
                                                        })
                                                        .inner;
                                                    if btn.clicked() {
                                                        self.controller.dispatch(
                                                            AppCommand::PlaySoundpad {
                                                                sound_id: sound.id.clone(),
                                                            },
                                                        );
                                                    }
                                                    if idx % 2 == 1 {
                                                        ui.end_row();
                                                    }
                                                }
                                            });
                                    });
                            }
                        });
                });
        }

        // Pílula flutuante centralizada no rodapé (fiel aos Prints 2 e 4 da Web)
        egui::Area::new(Id::unique("voxa_voice_floating_pill"))
            .anchor(Align2::CENTER_BOTTOM, Vec2::new(0.0, -14.0))
            .order(Order::Foreground)
            .show(ctx, |ui| {
                Frame::new()
                    .fill(palette.bg_surface)
                    .stroke(Stroke::new(1.0_f32, palette.border_strong))
                    .corner_radius(CornerRadius::same(26))
                    .shadow(palette.card_shadow())
                    .inner_margin(Margin::symmetric(14, 7))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 7.0;

                            // Sala conectada: ● Nome X/10
                            let (dot_rect, _) =
                                ui.allocate_exact_size(Vec2::splat(9.0), Sense::hover());
                            ui.painter()
                                .circle_filled(dot_rect.center(), 4.0, palette.success);
                            ui.label(
                                RichText::new(room_name)
                                    .size(13.0)
                                    .strong()
                                    .color(palette.text_primary),
                            );
                            widgets::status_badge(
                                ui,
                                &format!("{count}/{max_p}"),
                                palette.text_secondary,
                                palette.bg_control,
                            );

                            // Mini Voxa Música se houver faixa atual
                            if let Some(music) = &state.music_state {
                                if let Some(track) = &music.current_track {
                                    ui.separator();
                                    if !track.thumbnail_url.is_empty() {
                                        self.media_cache.show_media(
                                            ui,
                                            palette,
                                            &track.thumbnail_url,
                                            &state.preferences.api_base_url,
                                            state.access_token.as_deref(),
                                            Vec2::splat(24.0),
                                            CornerRadius::same(6),
                                            false,
                                            None,
                                        );
                                    }
                                    ui.vertical(|ui| {
                                        ui.spacing_mut().item_spacing.y = 0.0;
                                        ui.add_sized(
                                            Vec2::new(124.0, 15.0),
                                            Label::new(
                                                RichText::new(&track.title)
                                                    .size(11.5)
                                                    .strong()
                                                    .color(palette.text_primary),
                                            )
                                            .truncate(),
                                        )
                                        .on_hover_text(&track.title);
                                        let st_lbl = match music.status {
                                            MusicStatus::Playing => "Tocando",
                                            MusicStatus::Paused => "Pausado",
                                            MusicStatus::Loading => "Carregando",
                                            MusicStatus::Idle => "Pronto",
                                        };
                                        ui.label(
                                            RichText::new(st_lbl)
                                                .size(10.0)
                                                .color(palette.text_muted),
                                        );
                                    });

                                    let play_icon = if music.status == MusicStatus::Playing {
                                        VoxaIcon::Pause
                                    } else {
                                        VoxaIcon::Play
                                    };
                                    let play_tip = if music.status == MusicStatus::Playing {
                                        "Pausar música"
                                    } else {
                                        "Retomar música"
                                    };
                                    if icons::icon_button_styled(
                                        ui,
                                        play_icon,
                                        Vec2::splat(28.0),
                                        palette.text_primary,
                                        palette.bg_control,
                                        palette.bg_control_hover,
                                        Some(palette.border),
                                        CornerRadius::same(RADIUS_PILL),
                                        play_tip,
                                    )
                                    .clicked()
                                    {
                                        self.controller.dispatch(AppCommand::MusicPlayPause);
                                    }
                                    if icons::icon_button_styled(
                                        ui,
                                        VoxaIcon::SkipNext,
                                        Vec2::splat(28.0),
                                        palette.text_primary,
                                        palette.bg_control,
                                        palette.bg_control_hover,
                                        Some(palette.border),
                                        CornerRadius::same(RADIUS_PILL),
                                        "Próxima faixa",
                                    )
                                    .clicked()
                                    {
                                        self.controller.dispatch(AppCommand::MusicSkip);
                                    }
                                }
                            }

                            ui.separator();

                            // Soundpad popover toggle
                            if icons::icon_button_styled(
                                ui,
                                VoxaIcon::Soundpad,
                                Vec2::splat(30.0),
                                if self.show_soundpad_popover {
                                    palette.accent_text
                                } else {
                                    palette.text_secondary
                                },
                                if self.show_soundpad_popover {
                                    palette.accent_soft
                                } else {
                                    palette.bg_control
                                },
                                palette.bg_control_hover,
                                Some(if self.show_soundpad_popover {
                                    palette.accent
                                } else {
                                    palette.border
                                }),
                                CornerRadius::same(RADIUS_PILL),
                                "Soundpad",
                            )
                            .clicked()
                            {
                                self.show_soundpad_popover = !self.show_soundpad_popover;
                                if self.show_soundpad_popover && state.soundpad_sounds.is_empty() {
                                    self.controller.dispatch(AppCommand::LoadSoundpad);
                                }
                            }

                            // Microfone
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
                                Vec2::splat(30.0),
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

                            // Áudio / Ensurdecer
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
                                Vec2::splat(30.0),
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

                            // Abrir / Recolher Palco (chevron)
                            let stage_open = self.spaces_state.show_voice_stage
                                && state.active_section == ActiveSection::Spaces;
                            let (stage_icon, stage_tip) = if stage_open {
                                (VoxaIcon::ChevronDown, "Recolher palco")
                            } else {
                                (VoxaIcon::ChevronUp, "Abrir palco")
                            };
                            if icons::icon_button_styled(
                                ui,
                                stage_icon,
                                Vec2::splat(30.0),
                                if stage_open {
                                    palette.accent_text
                                } else {
                                    palette.text_primary
                                },
                                if stage_open {
                                    palette.accent_soft
                                } else {
                                    palette.bg_control
                                },
                                palette.bg_control_hover,
                                Some(if stage_open {
                                    palette.accent
                                } else {
                                    palette.border
                                }),
                                CornerRadius::same(RADIUS_PILL),
                                stage_tip,
                            )
                            .clicked()
                            {
                                if state.active_section != ActiveSection::Spaces {
                                    self.spaces_state.show_voice_stage = true;
                                    self.controller
                                        .dispatch(AppCommand::SelectSection(ActiveSection::Spaces));
                                } else {
                                    self.spaces_state.show_voice_stage =
                                        !self.spaces_state.show_voice_stage;
                                }
                            }

                            // Botão circular vermelho Sair
                            if icons::icon_button_styled(
                                ui,
                                VoxaIcon::Close,
                                Vec2::splat(30.0),
                                Color32::WHITE,
                                palette.danger,
                                palette.danger,
                                None,
                                CornerRadius::same(RADIUS_PILL),
                                "Sair da sala de voz",
                            )
                            .clicked()
                            {
                                self.spaces_state.show_voice_stage = false;
                                self.show_soundpad_popover = false;
                                self.controller.dispatch(AppCommand::LeaveVoiceRoom);
                            }
                        });
                    });
            });
    }
}

impl eframe::App for VoxaDesktopApp {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        let state = self.controller.snapshot();
        let palette = apply_theme(&ctx, state.preferences.dark_mode);

        ctx.request_repaint_after(Duration::from_millis(120));

        if !state.is_authenticated {
            egui::CentralPanel::default()
                .frame(Frame::new().fill(palette.bg_canvas))
                .show(ui, |ui| {
                    render_auth_view(ui, &palette, &state, &self.controller, &mut self.auth_state);
                });
            return;
        }

        self.render_topbar(ui, &palette, &state);
        self.render_banners(ui, &palette, &state);

        egui::CentralPanel::default()
            .frame(Frame::new().fill(palette.bg_canvas).inner_margin(0.0))
            .show(ui, |ui| match state.active_section {
                ActiveSection::Spaces => {
                    render_spaces_view(
                        &ctx,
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

        // Renderiza a pílula flutuante de voz + popover Soundpad em Foreground
        self.render_voice_floating_pill(&ctx, &palette, &state);
    }
}
