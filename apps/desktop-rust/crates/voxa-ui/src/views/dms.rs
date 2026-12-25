use egui::{
    Align, Color32, CornerRadius, Frame, Label, Layout, Margin, RichText, ScrollArea, Sense,
    Stroke, TextEdit, Ui, Vec2,
};
use voxa_application::{AppCommand, AppState, VoxaAppController};
use voxa_domain::MessageAttachmentType;

use crate::helpers::{
    avatar_color, format_time_hhmm, initials_of, is_within_group_window, resolve_media_url,
};
use crate::icons::{self, paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{VoxaPalette, RADIUS_LG, RADIUS_PILL, RADIUS_SM, RADIUS_XS};
use crate::widgets;

#[derive(Default)]
pub struct DmsViewState {
    pub search_query: String,
    pub message_input: String,
    pub editing_id: Option<String>,
    pub editing_text: String,
}

const QUICK_REACTIONS: [&str; 6] = ["👍", "❤️", "😂", "🔥", "🎉", "👀"];

pub fn render_dms_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut DmsViewState,
) {
    // Sidebar de conversas diretas (280px)
    egui::SidePanel::left("voxa_dm_list")
        .resizable(true)
        .default_width(280.0)
        .min_width(248.0)
        .max_width(340.0)
        .show_separator_line(false)
        .frame(
            Frame::new()
                .fill(palette.bg_sidebar)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .inner_margin(Margin::same(12)),
        )
        .show_inside(ui, |ui| {
            widgets::row_rtl(ui, |ui| {
                if icons::icon_button(
                    ui,
                    palette,
                    VoxaIcon::Refresh,
                    26.0,
                    "Atualizar conversas",
                    false,
                )
                .clicked()
                {
                    controller.dispatch(AppCommand::LoadDirectMessages);
                }
                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                    ui.label(
                        RichText::new("Mensagens")
                            .size(16.0)
                            .strong()
                            .color(palette.text_primary),
                    );
                });
            });

            ui.add_space(8.0);

            // Busca em pílula
            Frame::new()
                .fill(palette.bg_input)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .corner_radius(CornerRadius::same(RADIUS_PILL))
                .inner_margin(Margin::symmetric(10, 5))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal(|ui| {
                        let (r, _) = ui.allocate_exact_size(Vec2::splat(14.0), Sense::hover());
                        paint_icon(ui.painter(), r, VoxaIcon::Search, palette.text_muted);
                        ui.add_sized(
                            Vec2::new(ui.available_width(), 22.0),
                            TextEdit::singleline(&mut local.search_query)
                                .frame(false)
                                .hint_text("Filtrar conversas..."),
                        );
                    });
                });

            ui.add_space(10.0);
            let query = local.search_query.trim().to_ascii_lowercase();

            ScrollArea::vertical()
                .id_salt("dm_conv_list")
                .show(ui, |ui| {
                    for conv in &state.dm_conversations {
                        if !query.is_empty()
                            && !conv.peer.display_name.to_ascii_lowercase().contains(&query)
                            && !conv.peer.username.to_ascii_lowercase().contains(&query)
                        {
                            continue;
                        }

                        let selected =
                            state.selected_dm_user_id.as_deref() == Some(conv.peer.id.as_str());
                        let online = state.is_user_online(&conv.peer.id) || conv.peer.online;

                        let bg = if selected {
                            palette.bg_control_active
                        } else {
                            Color32::TRANSPARENT
                        };
                        let stroke = if selected {
                            Stroke::new(1.0_f32, palette.border)
                        } else {
                            Stroke::NONE
                        };

                        let card = Frame::new()
                            .fill(bg)
                            .stroke(stroke)
                            .corner_radius(CornerRadius::same(RADIUS_SM))
                            .inner_margin(Margin::symmetric(8, 7))
                            .show(ui, |ui| {
                                ui.set_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    let av = media_cache.show_avatar(
                                        ui,
                                        palette,
                                        conv.peer.avatar_url.as_deref(),
                                        &initials_of(&conv.peer.display_name),
                                        avatar_color(&conv.peer.id),
                                        34.0,
                                        &state.preferences.api_base_url,
                                        state.access_token.as_deref(),
                                    );
                                    if online {
                                        let dot = egui::pos2(
                                            av.rect.right() - 4.0,
                                            av.rect.bottom() - 4.0,
                                        );
                                        ui.painter().circle_filled(dot, 4.5, palette.success);
                                    }
                                    ui.vertical(|ui| {
                                        ui.add(
                                            Label::new(
                                                RichText::new(&conv.peer.display_name)
                                                    .size(13.5)
                                                    .strong()
                                                    .color(palette.text_primary),
                                            )
                                            .truncate(),
                                        );
                                        let preview = conv
                                            .last_message
                                            .as_ref()
                                            .map(|m| m.preview_text.as_str())
                                            .filter(|s| !s.is_empty())
                                            .unwrap_or("Iniciar conversa");
                                        ui.add(
                                            Label::new(
                                                RichText::new(preview)
                                                    .size(11.5)
                                                    .color(palette.text_muted),
                                            )
                                            .truncate(),
                                        );
                                    });
                                });
                            })
                            .response
                            .interact(Sense::click());

                        if card.clicked() {
                            controller.dispatch(AppCommand::SelectDmUser(conv.peer.id.clone()));
                        }
                        ui.add_space(3.0);
                    }
                });
        });

    // Área de chat DM (editorial + composer fixo no rodapé)
    egui::CentralPanel::default()
        .frame(widgets::panel_surface_frame(palette).outer_margin(Margin::same(10)))
        .show_inside(ui, |ui| {

                let Some(conv) = state.selected_dm_conversation() else {
                    ui.centered_and_justified(|ui| {
                        ui.label(
                            RichText::new("Selecione uma conversa direta.")
                                .size(15.0)
                                .color(palette.text_muted),
                        );
                    });
                    return;
                };

                let conv_id = conv.id.clone();
                let peer_name = conv.peer.display_name.clone();
                let peer_username = conv.peer.username.clone();
                let peer_id = conv.peer.id.clone();
                let peer_avatar = conv.peer.avatar_url.clone();
                let online = state.is_user_online(&peer_id) || conv.peer.online;

                // Header DM
                egui::TopBottomPanel::top("dm_chat_header")
                    .exact_height(54.0)
                    .show_separator_line(false)
                    .frame(
                        Frame::new()
                            .fill(palette.bg_surface_alt)
                            .stroke(Stroke::new(1.0_f32, palette.border))
                            .corner_radius(CornerRadius {
                                nw: RADIUS_LG,
                                ne: RADIUS_LG,
                                sw: 0,
                                se: 0,
                            })
                            .inner_margin(Margin::symmetric(16, 9)),
                    )
                    .show_inside(ui, |ui| {
                        ui.horizontal(|ui| {
                            media_cache.show_avatar(
                                ui,
                                palette,
                                peer_avatar.as_deref(),
                                &initials_of(&peer_name),
                                avatar_color(&peer_id),
                                32.0,
                                &state.preferences.api_base_url,
                                state.access_token.as_deref(),
                            );
                            ui.vertical(|ui| {
                                ui.label(
                                    RichText::new(&peer_name)
                                        .size(14.5)
                                        .strong()
                                        .color(palette.text_primary),
                                );
                                ui.horizontal(|ui| {
                                    ui.label(
                                        RichText::new(format!("@{peer_username}"))
                                            .size(11.5)
                                            .color(palette.text_muted),
                                    );
                                    let (lbl, fg, bg) = if online {
                                        ("Online", palette.success, palette.success_bg)
                                    } else {
                                        ("Offline", palette.text_muted, palette.bg_control)
                                    };
                                    widgets::status_badge(ui, lbl, fg, bg);
                                });
                            });
                        });
                    });

                // Composer DM fixo no rodapé (declarado ANTES do CentralPanel!)
                egui::TopBottomPanel::bottom("dm_chat_composer")
                    .show_separator_line(false)
                    .frame(
                        Frame::new()
                            .fill(palette.bg_surface)
                            .corner_radius(CornerRadius {
                                nw: 0,
                                ne: 0,
                                sw: RADIUS_LG,
                                se: RADIUS_LG,
                            })
                            .inner_margin(Margin {
                                left: 16,
                                right: 16,
                                top: 8,
                                bottom: 14,
                            }),
                    )
                    .show_inside(ui, |ui| {
                        let input_id = ui.make_persistent_id(("dm_composer_input", &conv_id));
                        let has_focus = ui.memory(|m| m.has_focus(input_id));
                        let stroke = if has_focus {
                            Stroke::new(1.5_f32, palette.accent)
                        } else {
                            Stroke::new(1.0_f32, palette.border_strong)
                        };

                        Frame::new()
                            .fill(palette.bg_input)
                            .stroke(stroke)
                            .corner_radius(CornerRadius::same(22))
                            .inner_margin(Margin::symmetric(12, 6))
                            .show(ui, |ui| {
                                ui.set_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    let w = (ui.available_width() - 40.0).max(100.0);
                                    let resp = ui.add_sized(
                                        Vec2::new(w, 30.0),
                                        TextEdit::singleline(&mut local.message_input)
                                            .id(input_id)
                                            .frame(false)
                                            .hint_text(format!("Mensagem para {peer_name}...")),
                                    );
                                    let enter = resp.lost_focus()
                                        && ui.input(|i| i.key_pressed(egui::Key::Enter));
                                    let can_send = !local.message_input.trim().is_empty();
                                    let send_click = icons::icon_button_styled(
                                        ui,
                                        VoxaIcon::Send,
                                        Vec2::splat(32.0),
                                        Color32::WHITE,
                                        if can_send {
                                            palette.accent_solid
                                        } else {
                                            palette.bg_control
                                        },
                                        if can_send {
                                            palette.accent_hover
                                        } else {
                                            palette.bg_control_hover
                                        },
                                        None,
                                        CornerRadius::same(RADIUS_PILL),
                                        "Enviar mensagem",
                                    )
                                    .clicked();
                                    if (enter || send_click) && can_send {
                                        controller.dispatch(AppCommand::SendDmMessage {
                                            conversation_id: conv_id.clone(),
                                            content: local.message_input.trim().to_string(),
                                            attachment: None,
                                        });
                                        local.message_input.clear();
                                        resp.request_focus();
                                    }
                                });
                            });
                    });

                // Lista editorial de mensagens DM (ZERO cards individuais)
                let my_id = state.current_user.as_ref().map(|u| u.id.as_str());
                let messages = state
                    .dm_messages
                    .get(&conv_id)
                    .map(|v| v.as_slice())
                    .unwrap_or(&[]);

                egui::CentralPanel::default()
                    .frame(
                        Frame::new()
                            .fill(palette.bg_surface)
                            .inner_margin(Margin::symmetric(18, 12)),
                    )
                    .show_inside(ui, |ui| {
                        ScrollArea::vertical()
                            .id_salt(("dm_messages", &conv_id))
                            .auto_shrink([false, false])
                            .stick_to_bottom(true)
                            .show(ui, |ui| {
                                for (idx, msg) in messages.iter().enumerate() {
                                    let is_mine = my_id == Some(msg.sender.id.as_str());
                                    let grouped = idx > 0
                                        && messages[idx - 1].sender.id == msg.sender.id
                                        && is_within_group_window(
                                            &messages[idx - 1].created_at,
                                            &msg.created_at,
                                            5,
                                        );

                                    if grouped {
                                        ui.add_space(2.0);
                                    } else if idx > 0 {
                                        ui.add_space(12.0);
                                    }

                                    let time_str = format_time_hhmm(&msg.created_at);

                                    ui.horizontal_top(|ui| {
                                        if grouped {
                                            ui.add_space(42.0);
                                        } else {
                                            media_cache.show_avatar(
                                                ui,
                                                palette,
                                                msg.sender.avatar_url.as_deref(),
                                                &initials_of(&msg.sender.display_name),
                                                avatar_color(&msg.sender.id),
                                                34.0,
                                                &state.preferences.api_base_url,
                                                state.access_token.as_deref(),
                                            );
                                        }

                                        ui.vertical(|ui| {
                                            ui.set_width(ui.available_width());

                                            if !grouped {
                                                widgets::row_rtl(ui, |ui| {
                                                        if is_mine {
                                                            if icons::icon_button(
                                                                ui,
                                                                palette,
                                                                VoxaIcon::Trash,
                                                                22.0,
                                                                "Apagar",
                                                                false,
                                                            )
                                                            .clicked()
                                                            {
                                                                controller.dispatch(
                                                                    AppCommand::DeleteDmMessage {
                                                                        conversation_id: conv_id
                                                                            .clone(),
                                                                        message_id: msg.id.clone(),
                                                                    },
                                                                );
                                                            }
                                                            if icons::icon_button(
                                                                ui,
                                                                palette,
                                                                VoxaIcon::Edit,
                                                                22.0,
                                                                "Editar",
                                                                false,
                                                            )
                                                            .clicked()
                                                            {
                                                                local.editing_id =
                                                                    Some(msg.id.clone());
                                                                local.editing_text =
                                                                    msg.content.clone();
                                                            }
                                                        }
                                                        ui.with_layout(
                                                            Layout::left_to_right(Align::Center),
                                                            |ui| {
                                                                ui.spacing_mut().item_spacing.x =
                                                                    6.0;
                                                                ui.label(
                                                                    RichText::new(
                                                                        &msg.sender.display_name,
                                                                    )
                                                                    .size(13.5)
                                                                    .strong()
                                                                    .color(palette.text_primary),
                                                                );
                                                                if !time_str.is_empty() {
                                                                    ui.label(
                                                                        RichText::new(&time_str)
                                                                            .size(11.5)
                                                                            .color(
                                                                                palette.text_muted,
                                                                            ),
                                                                    );
                                                                }
                                                                if msg.edited_at.is_some() {
                                                                    ui.label(
                                                                        RichText::new("(editada)")
                                                                            .size(11.0)
                                                                            .color(
                                                                                palette.text_muted,
                                                                            ),
                                                                    );
                                                                }
                                                            },
                                                        );
                                                    },
                                                );
                                            }

                                            if local.editing_id.as_deref() == Some(msg.id.as_str())
                                            {
                                                ui.add_space(4.0);
                                                ui.horizontal(|ui| {
                                                    let w = (ui.available_width() - 150.0).max(120.0);
                                                    ui.add_sized(
                                                        Vec2::new(w, 30.0),
                                                        TextEdit::singleline(
                                                            &mut local.editing_text,
                                                        ),
                                                    );
                                                    if widgets::primary_button(
                                                        ui, palette, "Salvar",
                                                    )
                                                    .clicked()
                                                    {
                                                        controller.dispatch(
                                                            AppCommand::EditDmMessage {
                                                                conversation_id: conv_id.clone(),
                                                                message_id: msg.id.clone(),
                                                                content: local.editing_text.clone(),
                                                            },
                                                        );
                                                        local.editing_id = None;
                                                    }
                                                    if widgets::secondary_button(
                                                        ui, palette, "Cancelar",
                                                    )
                                                    .clicked()
                                                    {
                                                        local.editing_id = None;
                                                    }
                                                });
                                            } else if !msg.content.is_empty() {
                                                ui.add(
                                                    Label::new(
                                                        RichText::new(&msg.content)
                                                            .size(14.0)
                                                            .color(palette.text_primary),
                                                    )
                                                    .wrap(),
                                                );
                                            }

                                            if let Some(att) = &msg.attachment {
                                                let url = resolve_media_url(
                                                    &state.preferences.api_base_url,
                                                    &att.url,
                                                );
                                                ui.add_space(5.0);
                                                match att.attachment_type {
                                                    MessageAttachmentType::Sticker => {
                                                        media_cache.show_media(
                                                            ui,
                                                            palette,
                                                            &url,
                                                            &state.preferences.api_base_url,
                                                            state.access_token.as_deref(),
                                                            Vec2::new(128.0, 128.0),
                                                            CornerRadius::same(RADIUS_XS),
                                                            false,
                                                            None,
                                                        );
                                                    }
                                                    MessageAttachmentType::Gif => {
                                                        media_cache.show_media(
                                                            ui,
                                                            palette,
                                                            &url,
                                                            &state.preferences.api_base_url,
                                                            state.access_token.as_deref(),
                                                            Vec2::new(340.0, 260.0),
                                                            CornerRadius::same(14),
                                                            true,
                                                            Some("GIF"),
                                                        );
                                                    }
                                                    MessageAttachmentType::Image => {
                                                        media_cache.show_media(
                                                            ui,
                                                            palette,
                                                            &url,
                                                            &state.preferences.api_base_url,
                                                            state.access_token.as_deref(),
                                                            Vec2::new(340.0, 260.0),
                                                            CornerRadius::same(14),
                                                            true,
                                                            None,
                                                        );
                                                    }
                                                }
                                            }

                                            ui.add_space(4.0);
                                            ui.horizontal_wrapped(|ui| {
                                                ui.spacing_mut().item_spacing = Vec2::new(5.0, 4.0);
                                                for r in &msg.reactions {
                                                    if widgets::reaction_pill(
                                                        ui,
                                                        palette,
                                                        &r.emoji,
                                                        r.count,
                                                        r.reacted_by_me,
                                                    )
                                                    .clicked()
                                                    {
                                                        controller.dispatch(
                                                            AppCommand::ToggleDmReaction {
                                                                conversation_id: conv_id.clone(),
                                                                message_id: msg.id.clone(),
                                                                emoji: r.emoji.clone(),
                                                            },
                                                        );
                                                    }
                                                }

                                                let menu_id = ui
                                                    .make_persistent_id(("dm_react", &msg.id));
                                                let btn = icons::icon_button_styled(
                                                    ui,
                                                    VoxaIcon::Smile,
                                                    Vec2::new(26.0, 24.0),
                                                    palette.text_muted,
                                                    palette.bg_control,
                                                    palette.bg_control_hover,
                                                    Some(palette.border),
                                                    CornerRadius::same(RADIUS_PILL),
                                                    "Adicionar reação",
                                                );
                                                if btn.clicked() {
                                                    ui.memory_mut(|m| m.toggle_popup(menu_id));
                                                }
                                                egui::popup_below_widget(
                                                    ui,
                                                    menu_id,
                                                    &btn,
                                                    egui::PopupCloseBehavior::CloseOnClick,
                                                    |ui| {
                                                        ui.horizontal(|ui| {
                                                            for emoji in QUICK_REACTIONS {
                                                                if ui.button(emoji).clicked() {
                                                                    controller.dispatch(
                                                                        AppCommand::ToggleDmReaction {
                                                                            conversation_id:
                                                                                conv_id.clone(),
                                                                            message_id: msg
                                                                                .id
                                                                                .clone(),
                                                                            emoji: emoji
                                                                                .to_string(),
                                                                        },
                                                                    );
                                                                }
                                                            }
                                                        });
                                                    },
                                                );
                                            });
                                        });
                                    });
                                }
                            });
                    });
        });
}
