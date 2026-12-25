use egui::{RichText, ScrollArea, TextEdit, Ui, Vec2};
use voxa_application::{AppCommand, AppState, VoxaAppController};

use crate::helpers::{avatar_color, initials_of};
use crate::theme::VoxaPalette;
use crate::widgets;

#[derive(Default)]
pub struct DmsViewState {
    pub message_input: String,
    pub editing_id: Option<String>,
    pub editing_text: String,
}

pub fn render_dms_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut DmsViewState,
) {
    egui::SidePanel::left("voxa_dm_list")
        .resizable(true)
        .default_width(250.0)
        .frame(
            egui::Frame::new()
                .fill(palette.bg_surface)
                .stroke(egui::Stroke::new(1.0_f32, palette.border))
                .inner_margin(12.0),
        )
        .show_inside(ui, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Mensagens Diretas").size(15.0).strong());
                if ui.small_button("↻").clicked() {
                    controller.dispatch(AppCommand::LoadDirectMessages);
                }
            });
            ui.separator();
            ScrollArea::vertical().show(ui, |ui| {
                for conv in &state.dm_conversations {
                    let selected = state.selected_dm_user_id.as_deref() == Some(conv.peer.id.as_str());
                    if ui.selectable_label(selected, &conv.peer.display_name).clicked() {
                        controller.dispatch(AppCommand::SelectDmUser(conv.peer.id.clone()));
                    }
                }
            });
        });

    egui::CentralPanel::default()
        .frame(egui::Frame::new().fill(palette.bg_canvas).inner_margin(14.0))
        .show_inside(ui, |ui| {
            let Some(conv) = state.selected_dm_conversation() else {
                ui.centered_and_justified(|ui| {
                    ui.label(RichText::new("Selecione uma conversa direta.").color(palette.text_muted));
                });
                return;
            };

            ui.horizontal(|ui| {
                widgets::avatar_circle(ui, &initials_of(&conv.peer.display_name), avatar_color(&conv.peer.id), 28.0);
                ui.label(RichText::new(&conv.peer.display_name).size(16.0).strong());
                ui.label(RichText::new(format!("@{}", conv.peer.username)).small().color(palette.text_muted));
            });
            ui.separator();

            let conv_id = conv.id.clone();
            let my_id = state.current_user.as_ref().map(|u| u.id.as_str());
            let messages = state.dm_messages.get(&conv_id).map(|v| v.as_slice()).unwrap_or(&[]);

            let scroll_h = (ui.available_height() - 60.0).max(160.0);
            ScrollArea::vertical()
                .id_salt(("dm_messages", &conv_id))
                .max_height(scroll_h)
                .stick_to_bottom(true)
                .show(ui, |ui| {
                    for msg in messages {
                        let is_mine = my_id == Some(msg.sender.id.as_str());
                        widgets::card_frame(palette).show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.horizontal(|ui| {
                                ui.label(RichText::new(&msg.sender.display_name).strong());
                                if msg.edited_at.is_some() {
                                    widgets::status_badge(ui, "editada", palette.text_muted, palette.bg_sidebar);
                                }
                                if is_mine {
                                    if ui.small_button("Editar").clicked() {
                                        local.editing_id = Some(msg.id.clone());
                                        local.editing_text = msg.content.clone();
                                    }
                                    if ui.small_button("Apagar").clicked() {
                                        controller.dispatch(AppCommand::DeleteDmMessage {
                                            conversation_id: conv_id.clone(),
                                            message_id: msg.id.clone(),
                                        });
                                    }
                                }
                            });
                            if local.editing_id.as_deref() == Some(msg.id.as_str()) {
                                ui.horizontal(|ui| {
                                    ui.add(TextEdit::singleline(&mut local.editing_text));
                                    if widgets::primary_button(ui, palette, "Salvar").clicked() {
                                        controller.dispatch(AppCommand::EditDmMessage {
                                            conversation_id: conv_id.clone(),
                                            message_id: msg.id.clone(),
                                            content: local.editing_text.clone(),
                                        });
                                        local.editing_id = None;
                                    }
                                });
                            } else {
                                ui.label(&msg.content);
                            }
                            ui.horizontal_wrapped(|ui| {
                                for r in &msg.reactions {
                                    if ui.selectable_label(r.reacted_by_me, format!("{} {}", r.emoji, r.count)).clicked() {
                                        controller.dispatch(AppCommand::ToggleDmReaction {
                                            conversation_id: conv_id.clone(),
                                            message_id: msg.id.clone(),
                                            emoji: r.emoji.clone(),
                                        });
                                    }
                                }
                            });
                        });
                        ui.add_space(6.0);
                    }
                });

            ui.horizontal(|ui| {
                let resp = ui.add_sized(
                    Vec2::new((ui.available_width() - 88.0).max(120.0), 34.0),
                    TextEdit::singleline(&mut local.message_input).hint_text("Escrever mensagem direta..."),
                );
                let enter = resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                if (enter || widgets::primary_button(ui, palette, "Enviar").clicked())
                    && !local.message_input.trim().is_empty()
                {
                    controller.dispatch(AppCommand::SendDmMessage {
                        conversation_id: conv_id,
                        content: local.message_input.trim().to_string(),
                        attachment: None,
                    });
                    local.message_input.clear();
                }
            });
        });
}

