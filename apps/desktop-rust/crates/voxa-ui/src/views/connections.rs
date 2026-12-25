use egui::{RichText, ScrollArea, TextEdit, Ui};
use voxa_application::{ActiveSection, AppCommand, AppState, VoxaAppController};

use crate::helpers::{avatar_color, initials_of};
use crate::theme::VoxaPalette;
use crate::widgets;

#[derive(Default)]
pub struct ConnectionsViewState {
    pub search_query: String,
}

pub fn render_connections_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut ConnectionsViewState,
) {
    ui.horizontal(|ui| {
        ui.label(RichText::new("Conexões & Amigos").size(18.0).strong());
        if widgets::secondary_button(ui, palette, "Atualizar").clicked() {
            controller.dispatch(AppCommand::LoadConnections);
        }
    });
    ui.separator();

    ui.horizontal(|ui| {
        ui.add(TextEdit::singleline(&mut local.search_query).hint_text("Buscar usuários por nome ou @username..."));
        if widgets::primary_button(ui, palette, "Buscar").clicked() && !local.search_query.trim().is_empty() {
            controller.dispatch(AppCommand::SearchUsers { query: local.search_query.trim().to_string() });
        }
    });

    ScrollArea::vertical().show(ui, |ui| {
        if !state.user_search_results.is_empty() {
            ui.add_space(8.0);
            ui.label(RichText::new("Resultados da busca").strong());
            for u in &state.user_search_results {
                widgets::card_frame(palette).show(ui, |ui| {
                    ui.horizontal(|ui| {
                        widgets::avatar_circle(ui, &initials_of(&u.display_name), avatar_color(&u.id), 26.0);
                        ui.label(RichText::new(&u.display_name).strong());
                        ui.label(RichText::new(format!("@{}", u.username)).small().color(palette.text_muted));
                        if widgets::primary_button(ui, palette, "Conectar").clicked() {
                            controller.dispatch(AppCommand::SendConnectionRequest { target_user_id: u.id.clone() });
                        }
                    });
                });
                ui.add_space(4.0);
            }
        }

        if !state.connections.incoming_pending.is_empty() {
            ui.add_space(10.0);
            ui.label(RichText::new("Pedidos recebidos").strong());
            for c in &state.connections.incoming_pending {
                widgets::card_frame(palette).show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.label(&c.peer.display_name);
                        if widgets::primary_button(ui, palette, "Aceitar").clicked() {
                            controller.dispatch(AppCommand::RespondConnectionRequest { connection_id: c.id.clone(), accept: true });
                        }
                        if widgets::danger_button(ui, palette, "Recusar").clicked() {
                            controller.dispatch(AppCommand::RespondConnectionRequest { connection_id: c.id.clone(), accept: false });
                        }
                    });
                });
                ui.add_space(4.0);
            }
        }

        ui.add_space(10.0);
        ui.label(RichText::new(format!("Conectados ({})", state.connections.connected.len())).strong());
        for c in &state.connections.connected {
            widgets::card_frame(palette).show(ui, |ui| {
                ui.horizontal(|ui| {
                    widgets::avatar_circle(ui, &initials_of(&c.peer.display_name), avatar_color(&c.peer.id), 26.0);
                    ui.label(RichText::new(&c.peer.display_name).strong());
                    let online = state.is_user_online(&c.peer.id) || c.peer.online;
                    let (lbl, fg, bg) = if online {
                        ("Online", palette.success, palette.success_bg)
                    } else {
                        ("Offline", palette.text_muted, palette.bg_sidebar)
                    };
                    widgets::status_badge(ui, lbl, fg, bg);
                    if widgets::secondary_button(ui, palette, "Mensagem").clicked() {
                        controller.dispatch(AppCommand::SelectSection(ActiveSection::DirectMessages));
                        controller.dispatch(AppCommand::SelectDmUser(c.peer.id.clone()));
                    }
                });
            });
            ui.add_space(4.0);
        }
    });
}
