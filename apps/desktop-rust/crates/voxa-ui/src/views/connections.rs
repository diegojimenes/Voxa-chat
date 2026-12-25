use egui::{
    Align, Color32, CornerRadius, Frame, Label, Layout, Margin, RichText, ScrollArea, Sense,
    Stroke, TextEdit, Ui, Vec2,
};
use voxa_application::{ActiveSection, AppCommand, AppState, VoxaAppController};

use crate::helpers::{avatar_color, initials_of};
use crate::icons::{self, paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{VoxaPalette, RADIUS_PILL};
use crate::widgets;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum ConnectionsTab {
    #[default]
    Connected,
    Incoming,
    Outgoing,
}

#[derive(Default)]
pub struct ConnectionsViewState {
    pub search_query: String,
    pub tab: ConnectionsTab,
}

pub fn render_connections_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut ConnectionsViewState,
) {
    ScrollArea::vertical()
        .id_salt("voxa_connections_scroll")
        .show(ui, |ui| {
            ui.with_layout(Layout::top_down(Align::Center), |ui| {
                let col_w = ui.available_width().clamp(380.0, 760.0);
                ui.allocate_ui_with_layout(
                    Vec2::new(col_w, 0.0),
                    Layout::top_down(Align::LEFT),
                    |ui| {
                        widgets::row_rtl(ui, |ui| {
                            if icons::icon_button(
                                ui,
                                palette,
                                VoxaIcon::Refresh,
                                30.0,
                                "Atualizar conexões",
                                false,
                            )
                            .clicked()
                            {
                                controller.dispatch(AppCommand::LoadConnections);
                            }
                            ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                ui.label(
                                    RichText::new("Conexões")
                                        .size(19.0)
                                        .strong()
                                        .color(palette.text_primary),
                                );
                            });
                        });

                        ui.add_space(10.0);

                        // Barra de busca em pílula
                        Frame::new()
                            .fill(palette.bg_input)
                            .stroke(Stroke::new(1.0_f32, palette.border_strong))
                            .corner_radius(CornerRadius::same(RADIUS_PILL))
                            .inner_margin(Margin::symmetric(12, 6))
                            .show(ui, |ui| {
                                ui.set_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    let (r, _) =
                                        ui.allocate_exact_size(Vec2::splat(16.0), Sense::hover());
                                    paint_icon(
                                        ui.painter(),
                                        r,
                                        VoxaIcon::Search,
                                        palette.text_muted,
                                    );
                                    let w = (ui.available_width() - 84.0).max(120.0);
                                    let resp = ui.add_sized(
                                        Vec2::new(w, 26.0),
                                        TextEdit::singleline(&mut local.search_query)
                                            .frame(false)
                                            .hint_text(
                                                "Buscar usuários por nome ou @username...",
                                            ),
                                    );
                                    let enter = resp.lost_focus()
                                        && ui.input(|i| i.key_pressed(egui::Key::Enter));
                                    if (enter
                                        || widgets::primary_button(ui, palette, "Buscar").clicked())
                                        && !local.search_query.trim().is_empty()
                                    {
                                        controller.dispatch(AppCommand::SearchUsers {
                                            query: local.search_query.trim().to_string(),
                                        });
                                    }
                                });
                            });

                        // Resultados da busca
                        if !state.user_search_results.is_empty() {
                            ui.add_space(12.0);
                            ui.label(
                                RichText::new("RESULTADOS DA BUSCA")
                                    .size(11.5)
                                    .strong()
                                    .color(palette.text_muted),
                            );
                            ui.add_space(6.0);
                            for u in &state.user_search_results {
                                widgets::card_frame(palette).show(ui, |ui| {
                                    ui.set_width(ui.available_width());
                                    widgets::row_rtl(ui, |ui| {
                                        if widgets::primary_button(ui, palette, "Conectar")
                                            .clicked()
                                        {
                                            controller.dispatch(
                                                AppCommand::SendConnectionRequest {
                                                    target_user_id: u.id.clone(),
                                                },
                                            );
                                        }
                                        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                            media_cache.show_avatar(
                                                ui,
                                                palette,
                                                u.avatar_url.as_deref(),
                                                &initials_of(&u.display_name),
                                                avatar_color(&u.id),
                                                38.0,
                                                &state.preferences.api_base_url,
                                                state.access_token.as_deref(),
                                            );
                                            ui.vertical(|ui| {
                                                ui.label(
                                                    RichText::new(&u.display_name)
                                                        .strong()
                                                        .color(palette.text_primary),
                                                );
                                                ui.label(
                                                    RichText::new(format!("@{}", u.username))
                                                        .size(12.0)
                                                        .color(palette.text_muted),
                                                );
                                            });
                                        });
                                    });
                                });
                                ui.add_space(6.0);
                            }
                        }

                        ui.add_space(12.0);

                        // Abas segmentadas em pílula
                        Frame::new()
                            .fill(palette.bg_control)
                            .corner_radius(CornerRadius::same(RADIUS_PILL))
                            .inner_margin(Margin::same(3))
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    let tabs = [
                                        (
                                            ConnectionsTab::Connected,
                                            format!(
                                                "Conectados ({})",
                                                state.connections.connected.len()
                                            ),
                                        ),
                                        (
                                            ConnectionsTab::Incoming,
                                            format!(
                                                "Recebidos ({})",
                                                state.connections.incoming_pending.len()
                                            ),
                                        ),
                                        (
                                            ConnectionsTab::Outgoing,
                                            format!(
                                                "Enviados ({})",
                                                state.connections.outgoing_pending.len()
                                            ),
                                        ),
                                    ];
                                    for (tab, label) in tabs {
                                        let active = local.tab == tab;
                                        let bg = if active {
                                            if palette.dark_mode {
                                                palette.bg_control_active
                                            } else {
                                                palette.bg_surface
                                            }
                                        } else {
                                            Color32::TRANSPARENT
                                        };
                                        let resp = ui
                                            .scope(|ui| {
                                                let v = ui.visuals_mut();
                                                v.widgets.inactive.weak_bg_fill = bg;
                                                v.widgets.inactive.bg_fill = bg;
                                                v.widgets.inactive.bg_stroke = if active {
                                                    Stroke::new(1.0_f32, palette.border)
                                                } else {
                                                    Stroke::NONE
                                                };
                                                ui.add(
                                                    egui::Button::new(
                                                        RichText::new(label).size(12.5).color(
                                                            if active {
                                                                palette.text_primary
                                                            } else {
                                                                palette.text_secondary
                                                            },
                                                        ),
                                                    )
                                                    .corner_radius(CornerRadius::same(RADIUS_PILL))
                                                    .min_size(Vec2::new(0.0, 28.0)),
                                                )
                                            })
                                            .inner;
                                        if resp.clicked() {
                                            local.tab = tab;
                                        }
                                    }
                                });
                            });

                        ui.add_space(10.0);

                        match local.tab {
                            ConnectionsTab::Connected => {
                                if state.connections.connected.is_empty() {
                                    ui.label(
                                        RichText::new("Você ainda não tem conexões.")
                                            .color(palette.text_muted),
                                    );
                                }
                                for c in &state.connections.connected {
                                    widgets::card_frame(palette).show(ui, |ui| {
                                        ui.set_width(ui.available_width());
                                        widgets::row_rtl(ui, |ui| {
                                                if widgets::secondary_button(
                                                    ui, palette, "Mensagem",
                                                )
                                                .clicked()
                                                {
                                                    controller.dispatch(AppCommand::SelectSection(
                                                        ActiveSection::DirectMessages,
                                                    ));
                                                    controller.dispatch(AppCommand::SelectDmUser(
                                                        c.peer.id.clone(),
                                                    ));
                                                }
                                                ui.with_layout(
                                                    Layout::left_to_right(Align::Center),
                                                    |ui| {
                                                        media_cache.show_avatar(
                                                            ui,
                                                            palette,
                                                            c.peer.avatar_url.as_deref(),
                                                            &initials_of(&c.peer.display_name),
                                                            avatar_color(&c.peer.id),
                                                            38.0,
                                                            &state.preferences.api_base_url,
                                                            state.access_token.as_deref(),
                                                        );
                                                        ui.vertical(|ui| {
                                                            ui.horizontal(|ui| {
                                                                ui.add(
                                                                    Label::new(
                                                                        RichText::new(
                                                                            &c.peer.display_name,
                                                                        )
                                                                        .strong()
                                                                        .color(
                                                                            palette.text_primary,
                                                                        ),
                                                                    )
                                                                    .truncate(),
                                                                );
                                                                let online = state
                                                                    .is_user_online(&c.peer.id)
                                                                    || c.peer.online;
                                                                let (lbl, fg, bg) = if online {
                                                                    (
                                                                        "Online",
                                                                        palette.success,
                                                                        palette.success_bg,
                                                                    )
                                                                } else {
                                                                    (
                                                                        "Offline",
                                                                        palette.text_muted,
                                                                        palette.bg_control,
                                                                    )
                                                                };
                                                                widgets::status_badge(
                                                                    ui, lbl, fg, bg,
                                                                );
                                                            });
                                                            ui.label(
                                                                RichText::new(format!(
                                                                    "@{}",
                                                                    c.peer.username
                                                                ))
                                                                .size(12.0)
                                                                .color(palette.text_muted),
                                                            );
                                                        });
                                                    },
                                                );
                                            },
                                        );
                                    });
                                    ui.add_space(6.0);
                                }
                            }
                            ConnectionsTab::Incoming => {
                                if state.connections.incoming_pending.is_empty() {
                                    ui.label(
                                        RichText::new("Nenhum pedido recebido.")
                                            .color(palette.text_muted),
                                    );
                                }
                                for c in &state.connections.incoming_pending {
                                    widgets::card_frame(palette).show(ui, |ui| {
                                        ui.set_width(ui.available_width());
                                        widgets::row_rtl(ui, |ui| {
                                                if widgets::danger_button(ui, palette, "Recusar")
                                                    .clicked()
                                                {
                                                    controller.dispatch(
                                                        AppCommand::RespondConnectionRequest {
                                                            connection_id: c.id.clone(),
                                                            accept: false,
                                                        },
                                                    );
                                                }
                                                if widgets::primary_button(ui, palette, "Aceitar")
                                                    .clicked()
                                                {
                                                    controller.dispatch(
                                                        AppCommand::RespondConnectionRequest {
                                                            connection_id: c.id.clone(),
                                                            accept: true,
                                                        },
                                                    );
                                                }
                                                ui.with_layout(
                                                    Layout::left_to_right(Align::Center),
                                                    |ui| {
                                                        media_cache.show_avatar(
                                                            ui,
                                                            palette,
                                                            c.peer.avatar_url.as_deref(),
                                                            &initials_of(&c.peer.display_name),
                                                            avatar_color(&c.peer.id),
                                                            38.0,
                                                            &state.preferences.api_base_url,
                                                            state.access_token.as_deref(),
                                                        );
                                                        ui.vertical(|ui| {
                                                            ui.label(
                                                                RichText::new(
                                                                    &c.peer.display_name,
                                                                )
                                                                .strong()
                                                                .color(palette.text_primary),
                                                            );
                                                            ui.label(
                                                                RichText::new(format!(
                                                                    "@{}",
                                                                    c.peer.username
                                                                ))
                                                                .size(12.0)
                                                                .color(palette.text_muted),
                                                            );
                                                        });
                                                    },
                                                );
                                            },
                                        );
                                    });
                                    ui.add_space(6.0);
                                }
                            }
                            ConnectionsTab::Outgoing => {
                                if state.connections.outgoing_pending.is_empty() {
                                    ui.label(
                                        RichText::new("Nenhum pedido enviado pendente.")
                                            .color(palette.text_muted),
                                    );
                                }
                                for c in &state.connections.outgoing_pending {
                                    widgets::card_frame(palette).show(ui, |ui| {
                                        ui.set_width(ui.available_width());
                                        widgets::row_rtl(ui, |ui| {
                                                widgets::status_badge(
                                                    ui,
                                                    "Pendente",
                                                    palette.warning,
                                                    palette.warning_bg,
                                                );
                                                ui.with_layout(
                                                    Layout::left_to_right(Align::Center),
                                                    |ui| {
                                                        media_cache.show_avatar(
                                                            ui,
                                                            palette,
                                                            c.peer.avatar_url.as_deref(),
                                                            &initials_of(&c.peer.display_name),
                                                            avatar_color(&c.peer.id),
                                                            38.0,
                                                            &state.preferences.api_base_url,
                                                            state.access_token.as_deref(),
                                                        );
                                                        ui.vertical(|ui| {
                                                            ui.label(
                                                                RichText::new(
                                                                    &c.peer.display_name,
                                                                )
                                                                .strong()
                                                                .color(palette.text_primary),
                                                            );
                                                            ui.label(
                                                                RichText::new(format!(
                                                                    "@{}",
                                                                    c.peer.username
                                                                ))
                                                                .size(12.0)
                                                                .color(palette.text_muted),
                                                            );
                                                        });
                                                    },
                                                );
                                            },
                                        );
                                    });
                                    ui.add_space(6.0);
                                }
                            }
                        }
                    },
                );
            });
        });
}
