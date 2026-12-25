use egui::{Align, Image, Layout, RichText, ScrollArea, Slider, TextEdit, Ui, Vec2};
use voxa_application::{AppCommand, AppState, VoxaAppController};
use voxa_domain::{ChannelType, GroupRole, MessageAttachmentInput, MusicStatus, VOICE_MAX_PARTICIPANTS};

use crate::helpers::{avatar_color, format_duration, guess_image_mime, initials_of, resolve_media_url};
use crate::theme::VoxaPalette;
use crate::widgets;

#[derive(Default)]
pub struct SpacesViewState {
    pub message_input: String,
    pub editing_message_id: Option<String>,
    pub editing_message_text: String,
    pub show_gif_picker: bool,
    pub gif_query: String,
    pub show_sticker_picker: bool,
    pub show_voice_stage: bool,
    pub music_query: String,
    pub show_create_group: bool,
    pub new_group_name: String,
    pub new_group_desc: String,
    pub join_invite_code: String,
    pub show_create_channel: Option<ChannelType>,
    pub new_channel_name: String,
    pub show_space_settings: bool,
    pub edit_group_name: String,
    pub edit_group_desc: String,
}

const QUICK_REACTIONS: [&str; 6] = ["👍", "❤️", "😂", "🔥", "🎉", "👀"];

pub fn render_spaces_view(
    ctx: &egui::Context,
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut SpacesViewState,
) {
    render_modals(ctx, palette, state, controller, local);

    egui::SidePanel::left("voxa_spaces_rail")
        .resizable(false)
        .exact_width(64.0)
        .frame(egui::Frame::new().fill(palette.bg_sidebar).inner_margin(8.0))
        .show_inside(ui, |ui| {
            ui.vertical_centered(|ui| {
                ScrollArea::vertical().show(ui, |ui| {
                    for group in &state.groups {
                        let is_selected = state.selected_group_id.as_deref() == Some(group.id.as_str());
                        let bg = if is_selected {
                            palette.accent
                        } else {
                            avatar_color(&group.id)
                        };
                        let resp = widgets::avatar_circle(ui, &initials_of(&group.name), bg, 40.0)
                            .on_hover_text(&group.name);
                        if resp.clicked() {
                            controller.dispatch(AppCommand::SelectGroup(group.id.clone()));
                        }
                        ui.add_space(6.0);
                    }
                    ui.separator();
                    ui.add_space(4.0);
                    if widgets::secondary_button(ui, palette, "+")
                        .on_hover_text("Criar ou entrar em um espaço")
                        .clicked()
                    {
                        local.show_create_group = true;
                    }
                });
            });
        });

    egui::SidePanel::left("voxa_channels_sidebar")
        .resizable(true)
        .default_width(248.0)
        .min_width(210.0)
        .max_width(340.0)
        .frame(
            egui::Frame::new()
                .fill(palette.bg_surface)
                .stroke(egui::Stroke::new(1.0_f32, palette.border))
                .inner_margin(12.0),
        )
        .show_inside(ui, |ui| {
            render_channels_sidebar(ui, palette, state, controller, local);
        });

    if local.show_voice_stage || state.active_voice_channel_id.is_some() {
        egui::SidePanel::right("voxa_voice_music_panel")
            .resizable(true)
            .default_width(320.0)
            .min_width(280.0)
            .max_width(440.0)
            .frame(
                egui::Frame::new()
                    .fill(palette.bg_canvas)
                    .stroke(egui::Stroke::new(1.0_f32, palette.border))
                    .inner_margin(12.0),
            )
            .show_inside(ui, |ui| {
                render_voice_and_music_panel(ui, palette, state, controller, local);
            });
    }

    egui::CentralPanel::default()
        .frame(egui::Frame::new().fill(palette.bg_canvas).inner_margin(14.0))
        .show_inside(ui, |ui| {
            render_channel_chat(ui, palette, state, controller, local);
        });
}

fn render_channels_sidebar(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut SpacesViewState,
) {
    let Some(group) = state.group_details.as_ref() else {
        ui.vertical_centered(|ui| {
            ui.add_space(24.0);
            ui.label(RichText::new("Nenhum espaço selecionado").color(palette.text_muted));
            ui.add_space(8.0);
            if widgets::primary_button(ui, palette, "Criar / Entrar").clicked() {
                local.show_create_group = true;
            }
        });
        return;
    };

    ui.horizontal(|ui| {
        ui.label(RichText::new(&group.name).size(16.0).strong().color(palette.text_primary));
        if group.my_role == GroupRole::Owner {
            widgets::status_badge(ui, "Dono", palette.accent, palette.bg_sidebar);
        }
    });

    ui.add_space(4.0);
    ui.horizontal(|ui| {
        ui.label(RichText::new(format!("Convite: {}", group.invite_code)).small().color(palette.text_secondary));
        if ui.small_button("Copiar").clicked() {
            ui.ctx().copy_text(group.invite_code.clone());
        }
        if group.my_role == GroupRole::Owner {
            if ui.small_button("Novo").clicked() {
                controller.dispatch(AppCommand::RegenerateInvite { group_id: group.id.clone() });
            }
            if ui.small_button("Configurar").clicked() {
                local.edit_group_name = group.name.clone();
                local.edit_group_desc = group.description.clone().unwrap_or_default();
                local.show_space_settings = true;
            }
        }
    });

    ui.add_space(8.0);
    ui.separator();

    ScrollArea::vertical().show(ui, |ui| {
        ui.add_space(6.0);
        if let Some(resp) = widgets::section_header(ui, palette, "CONVERSAS", Some("+ Canal")) {
            if resp.clicked() {
                local.new_channel_name.clear();
                local.show_create_channel = Some(ChannelType::Text);
            }
        }

        for channel in state.channels.iter().filter(|c| c.channel_type == ChannelType::Text) {
            let selected = state.selected_text_channel_id.as_deref() == Some(channel.id.as_str());
            if ui.selectable_label(selected, RichText::new(format!("#  {}", channel.name)).size(14.0)).clicked() {
                controller.dispatch(AppCommand::SelectTextChannel(channel.id.clone()));
            }
        }

        ui.add_space(14.0);
        if let Some(resp) = widgets::section_header(ui, palette, "SALAS DE VOZ", Some("+ Voz")) {
            if resp.clicked() {
                local.new_channel_name.clear();
                local.show_create_channel = Some(ChannelType::Voice);
            }
        }

        for channel in state.channels.iter().filter(|c| c.channel_type == ChannelType::Voice) {
            let is_active = state.active_voice_channel_id.as_deref() == Some(channel.id.as_str());
            let room_state = state.voice_room(&channel.id);
            let participants = room_state.map(|r| r.participants.as_slice()).unwrap_or(&[]);
            let count = if !participants.is_empty() {
                participants.len() as u32
            } else {
                channel.active_voice_count
            };
            let max_p = channel.max_participants.unwrap_or(VOICE_MAX_PARTICIPANTS);
            let frame = if is_active {
                widgets::active_voice_card_frame(palette)
            } else {
                widgets::card_frame(palette)
            };

            frame.show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal(|ui| {
                    ui.label(RichText::new(format!("🔊 {}", channel.name)).strong().color(palette.text_primary));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        let (fg, bg) = if is_active {
                            (palette.success, palette.success_bg)
                        } else {
                            (palette.text_secondary, palette.bg_sidebar)
                        };
                        widgets::status_badge(ui, &format!("{count}/{max_p}"), fg, bg);
                    });
                });

                for p in participants {
                    ui.add_space(3.0);
                    ui.horizontal(|ui| {
                        widgets::avatar_circle(ui, &initials_of(&p.display_name), avatar_color(&p.user_id), 20.0);
                        ui.label(RichText::new(&p.display_name).small().color(palette.text_secondary));
                        if p.muted {
                            ui.label(RichText::new("🔇").small());
                        }
                        if p.speaking {
                            ui.label(RichText::new("●").small().color(palette.success));
                        }
                    });
                }

                ui.add_space(6.0);
                if is_active {
                    ui.horizontal(|ui| {
                        if widgets::secondary_button(ui, palette, "Abrir palco").clicked() {
                            local.show_voice_stage = true;
                        }
                        if widgets::danger_button(ui, palette, "Sair").clicked() {
                            controller.dispatch(AppCommand::LeaveVoiceRoom);
                        }
                    });
                } else if widgets::primary_button(ui, palette, "Entrar").clicked() {
                    local.show_voice_stage = true;
                    controller.dispatch(AppCommand::JoinVoiceRoom(channel.id.clone()));
                }
            });
            ui.add_space(8.0);
        }
    });
}

fn render_channel_chat(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut SpacesViewState,
) {
    let Some(channel_id) = state.selected_text_channel_id.clone() else {
        ui.centered_and_justified(|ui| {
            ui.label(RichText::new("Selecione um canal de texto para conversar.").size(15.0).color(palette.text_muted));
        });
        return;
    };

    let channel_name = state
        .channels
        .iter()
        .find(|c| c.id == channel_id)
        .map(|c| c.name.as_str())
        .unwrap_or("geral");

    ui.horizontal(|ui| {
        ui.label(RichText::new(format!("# {channel_name}")).size(17.0).strong().color(palette.text_primary));
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            let stage_label = if local.show_voice_stage { "Ocultar Voz & Música" } else { "Voz & Música" };
            if widgets::secondary_button(ui, palette, stage_label).clicked() {
                local.show_voice_stage = !local.show_voice_stage;
            }
        });
    });
    ui.separator();

    let my_user_id = state.current_user.as_ref().map(|u| u.id.as_str());
    let messages = state.channel_messages.get(&channel_id).map(|v| v.as_slice()).unwrap_or(&[]);
    let composer_h = if local.show_gif_picker || local.show_sticker_picker { 210.0 } else { 64.0 };
    let scroll_h = (ui.available_height() - composer_h).max(160.0);

    ScrollArea::vertical()
        .id_salt(("channel_messages", &channel_id))
        .max_height(scroll_h)
        .stick_to_bottom(true)
        .show(ui, |ui| {
            for msg in messages {
                let is_mine = my_user_id == Some(msg.author.id.as_str());
                widgets::card_frame(palette).show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal(|ui| {
                        widgets::avatar_circle(ui, &initials_of(&msg.author.display_name), avatar_color(&msg.author.id), 28.0);
                        ui.vertical(|ui| {
                            ui.horizontal(|ui| {
                                ui.label(RichText::new(&msg.author.display_name).strong().color(palette.text_primary));
                                ui.label(RichText::new(format!("@{}", msg.author.username)).small().color(palette.text_muted));
                                if msg.edited_at.is_some() {
                                    widgets::status_badge(ui, "editada", palette.text_muted, palette.bg_sidebar);
                                }
                                if is_mine {
                                    if ui.small_button("Editar").clicked() {
                                        local.editing_message_id = Some(msg.id.clone());
                                        local.editing_message_text = msg.content.clone();
                                    }
                                    if ui.small_button("Apagar").clicked() {
                                        controller.dispatch(AppCommand::DeleteChannelMessage {
                                            channel_id: channel_id.clone(),
                                            message_id: msg.id.clone(),
                                        });
                                    }
                                }
                            });

                            if local.editing_message_id.as_deref() == Some(msg.id.as_str()) {
                                ui.horizontal(|ui| {
                                    ui.add(TextEdit::singleline(&mut local.editing_message_text));
                                    if widgets::primary_button(ui, palette, "Salvar").clicked() {
                                        controller.dispatch(AppCommand::EditChannelMessage {
                                            channel_id: channel_id.clone(),
                                            message_id: msg.id.clone(),
                                            content: local.editing_message_text.clone(),
                                        });
                                        local.editing_message_id = None;
                                    }
                                    if widgets::secondary_button(ui, palette, "Cancelar").clicked() {
                                        local.editing_message_id = None;
                                    }
                                });
                            } else if !msg.content.is_empty() {
                                ui.label(RichText::new(&msg.content).color(palette.text_primary));
                            }

                            if let Some(att) = &msg.attachment {
                                let url = resolve_media_url(&state.preferences.api_base_url, &att.url);
                                ui.add_space(4.0);
                                ui.add(Image::from_uri(url).max_size(Vec2::new(280.0, 220.0)).corner_radius(8.0));
                            }

                            ui.add_space(4.0);
                            ui.horizontal_wrapped(|ui| {
                                for r in &msg.reactions {
                                    if ui.selectable_label(r.reacted_by_me, format!("{} {}", r.emoji, r.count)).clicked() {
                                        controller.dispatch(AppCommand::ToggleChannelReaction {
                                            channel_id: channel_id.clone(),
                                            message_id: msg.id.clone(),
                                            emoji: r.emoji.clone(),
                                        });
                                    }
                                }
                                ui.menu_button("+ 😀", |ui| {
                                    ui.horizontal(|ui| {
                                        for emoji in QUICK_REACTIONS {
                                            if ui.button(emoji).clicked() {
                                                controller.dispatch(AppCommand::ToggleChannelReaction {
                                                    channel_id: channel_id.clone(),
                                                    message_id: msg.id.clone(),
                                                    emoji: emoji.to_string(),
                                                });
                                                ui.close_menu();
                                            }
                                        }
                                    });
                                });
                            });
                        });
                    });
                });
                ui.add_space(6.0);
            }
        });

    if local.show_gif_picker {
        widgets::card_frame(palette).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.add(TextEdit::singleline(&mut local.gif_query).hint_text("Buscar GIFs..."));
                if widgets::primary_button(ui, palette, "Buscar").clicked() {
                    controller.dispatch(AppCommand::SearchGifs { query: local.gif_query.clone(), limit: Some(12) });
                }
                if ui.small_button("Fechar").clicked() { local.show_gif_picker = false; }
            });
            ScrollArea::horizontal().max_height(100.0).show(ui, |ui| {
                ui.horizontal(|ui| {
                    for gif in &state.gif_results {
                        if ui.button(&gif.title).clicked() {
                            controller.dispatch(AppCommand::SendChannelMessage {
                                channel_id: channel_id.clone(),
                                content: String::new(),
                                attachment: Some(MessageAttachmentInput::Gif {
                                    media_key: None,
                                    url: Some(gif.url.clone()),
                                    label: Some(gif.title.clone()),
                                    width: Some(gif.width),
                                    height: Some(gif.height),
                                }),
                            });
                            local.show_gif_picker = false;
                        }
                    }
                });
            });
        });
    }

    if local.show_sticker_picker {
        widgets::card_frame(palette).show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.label(RichText::new("Figurinhas").strong());
                if ui.small_button("Atualizar").clicked() { controller.dispatch(AppCommand::LoadStickers); }
                if ui.small_button("Fechar").clicked() { local.show_sticker_picker = false; }
            });
            ScrollArea::horizontal().max_height(90.0).show(ui, |ui| {
                ui.horizontal(|ui| {
                    for pack in &state.sticker_packs {
                        for st in &pack.stickers {
                            if ui.button(&st.label).clicked() {
                                controller.dispatch(AppCommand::SendChannelMessage {
                                    channel_id: channel_id.clone(),
                                    content: String::new(),
                                    attachment: Some(MessageAttachmentInput::Sticker { sticker_id: st.id.clone() }),
                                });
                                local.show_sticker_picker = false;
                            }
                        }
                    }
                });
            });
        });
    }

    ui.add_space(6.0);
    ui.horizontal(|ui| {
        if widgets::secondary_button(ui, palette, "📎").on_hover_text("Enviar imagem").clicked() {
            if let Some(path) = rfd::FileDialog::new()
                .add_filter("Imagens", &["png", "jpg", "jpeg", "webp", "gif"])
                .pick_file()
            {
                if let Ok(bytes) = std::fs::read(&path) {
                    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("image.png").to_string();
                    let mime_type = guess_image_mime(&file_name).to_string();
                    controller.dispatch(AppCommand::UploadChatMedia { file_name, mime_type, bytes });
                }
            }
        }
        if widgets::secondary_button(ui, palette, "GIF").clicked() {
            local.show_gif_picker = !local.show_gif_picker;
            local.show_sticker_picker = false;
        }
        if widgets::secondary_button(ui, palette, "😀").clicked() {
            local.show_sticker_picker = !local.show_sticker_picker;
            local.show_gif_picker = false;
            if state.sticker_packs.is_empty() { controller.dispatch(AppCommand::LoadStickers); }
        }

        let input_resp = ui.add_sized(
            Vec2::new((ui.available_width() - 88.0).max(120.0), 34.0),
            TextEdit::singleline(&mut local.message_input).hint_text(format!("Mensagem em #{channel_name}")),
        );
        let send_enter = input_resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
        let send_click = widgets::primary_button(ui, palette, "Enviar").clicked();
        if (send_enter || send_click) && !local.message_input.trim().is_empty() {
            controller.dispatch(AppCommand::SendChannelMessage {
                channel_id,
                content: local.message_input.trim().to_string(),
                attachment: None,
            });
            local.message_input.clear();
        }
    });
}

fn render_voice_and_music_panel(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut SpacesViewState,
) {
    ScrollArea::vertical().show(ui, |ui| {
        ui.horizontal(|ui| {
            ui.label(RichText::new("Palco de Voz & Música").size(15.0).strong());
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if ui.small_button("Recolher").clicked() {
                    local.show_voice_stage = false;
                }
            });
        });
        ui.add_space(6.0);

        if let Some(err) = &state.voice_error {
            widgets::alert_banner(ui, palette, err, true);
            ui.add_space(6.0);
        }

        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(ui.available_width());
            if let Some(active_id) = &state.active_voice_channel_id {
                let room_name = state
                    .channels
                    .iter()
                    .find(|c| &c.id == active_id)
                    .map(|c| c.name.as_str())
                    .unwrap_or("Sala de Voz");
                ui.horizontal(|ui| {
                    ui.label(RichText::new(format!("Conectado: {room_name}")).strong().color(palette.success));
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if widgets::danger_button(ui, palette, "Sair").clicked() {
                            controller.dispatch(AppCommand::LeaveVoiceRoom);
                        }
                    });
                });
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    let mute_label = if state.muted { "🔇 Mutado" } else { "🎙 Microfone" };
                    if widgets::secondary_button(ui, palette, mute_label).clicked() {
                        controller.dispatch(AppCommand::ToggleMute);
                    }
                    let deaf_label = if state.deafened { "🔕 Sem áudio" } else { "🎧 Áudio" };
                    if widgets::secondary_button(ui, palette, deaf_label).clicked() {
                        controller.dispatch(AppCommand::ToggleDeafen);
                    }
                });
                ui.add_space(6.0);
                ui.add(
                    egui::ProgressBar::new(state.input_level.clamp(0.0, 1.0))
                        .text("Nível do microfone")
                        .fill(palette.success),
                );
                if let Some(room) = state.voice_room(active_id) {
                    ui.add_space(8.0);
                    ui.label(RichText::new("Participantes").small().strong().color(palette.text_muted));
                    for p in &room.participants {
                        ui.horizontal(|ui| {
                            ui.label(&p.display_name);
                            let mut vol = state
                                .preferences
                                .participant_volumes
                                .get(&p.user_id)
                                .copied()
                                .unwrap_or(1.0);
                            if ui.add(Slider::new(&mut vol, 0.0..=2.0).show_value(false)).changed() {
                                controller.dispatch(AppCommand::SetParticipantVolume {
                                    user_id: p.user_id.clone(),
                                    volume: vol,
                                });
                            }
                        });
                    }
                }
            } else {
                ui.label(
                    RichText::new("Entre em qualquer sala de voz à esquerda para ativar áudio, música e soundpad.")
                        .small()
                        .color(palette.text_muted),
                );
            }
        });

        ui.add_space(10.0);

        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal(|ui| {
                ui.label(RichText::new("🎵 Voxa Música").strong().color(palette.text_primary));
                let status_label = match state.music_state.as_ref().map(|m| m.status) {
                    Some(MusicStatus::Playing) => "Tocando",
                    Some(MusicStatus::Paused) => "Pausado",
                    Some(MusicStatus::Loading) => "Carregando",
                    _ => "Pronto",
                };
                widgets::status_badge(ui, status_label, palette.text_secondary, palette.bg_sidebar);
            });

            if let Some(err) = &state.music_error {
                ui.add_space(6.0);
                widgets::alert_banner(ui, palette, err, true);
            }

            if let Some(music) = &state.music_state {
                if let Some(track) = &music.current_track {
                    ui.add_space(6.0);
                    ui.label(RichText::new(&track.title).strong());
                    ui.label(
                        RichText::new(format!("{} • {}", track.channel_name, format_duration(track.duration_sec)))
                            .small()
                            .color(palette.text_muted),
                    );
                    ui.add_space(4.0);
                    ui.horizontal(|ui| {
                        let play_lbl = if music.status == MusicStatus::Playing { "⏸ Pausar" } else { "▶ Tocar" };
                        if widgets::primary_button(ui, palette, play_lbl).clicked() {
                            controller.dispatch(AppCommand::MusicPlayPause);
                        }
                        if widgets::secondary_button(ui, palette, "⏭ Pular").clicked() {
                            controller.dispatch(AppCommand::MusicSkip);
                        }
                        if widgets::danger_button(ui, palette, "⏹ Parar").clicked() {
                            controller.dispatch(AppCommand::MusicStop);
                        }
                    });
                } else {
                    ui.add_space(4.0);
                    ui.label(RichText::new("Nada tocando agora").small().color(palette.text_muted));
                }

                let mut music_vol = state.preferences.music_volume;
                ui.horizontal(|ui| {
                    ui.label(RichText::new("Vol").small());
                    if ui.add(Slider::new(&mut music_vol, 0.0..=1.0)).changed() {
                        controller.dispatch(AppCommand::SetMusicVolume(music_vol));
                    }
                });

                if !music.queue.is_empty() {
                    ui.add_space(4.0);
                    ui.label(RichText::new(format!("Fila ({})", music.queue.len())).small().strong());
                    for item in &music.queue {
                        ui.horizontal(|ui| {
                            ui.label(RichText::new(&item.title).small());
                            if ui.small_button("✕").clicked() {
                                controller.dispatch(AppCommand::MusicRemoveTrack { track_id: item.id.clone() });
                            }
                        });
                    }
                }
            }

            if let Some(active_id) = state.active_voice_channel_id.clone() {
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    ui.add_sized(
                        Vec2::new((ui.available_width() - 78.0).max(100.0), 28.0),
                        TextEdit::singleline(&mut local.music_query).hint_text("Buscar no YouTube ou colar link..."),
                    );
                    if widgets::primary_button(ui, palette, "Buscar").clicked() && !local.music_query.trim().is_empty() {
                        let q = local.music_query.trim().to_string();
                        if q.starts_with("http://") || q.starts_with("https://") {
                            controller.dispatch(AppCommand::AddMusicToQueue {
                                channel_id: active_id.clone(),
                                track_id: None,
                                url: Some(q),
                            });
                        } else {
                            controller.dispatch(AppCommand::SearchMusic {
                                channel_id: active_id.clone(),
                                query: q,
                            });
                        }
                    }
                });

                for res in &state.music_search_results {
                    ui.add_space(4.0);
                    ui.horizontal(|ui| {
                        ui.vertical(|ui| {
                            ui.label(RichText::new(&res.title).small().strong());
                            ui.label(
                                RichText::new(format!("{} • {}", res.channel_name, format_duration(res.duration_sec)))
                                    .small()
                                    .color(palette.text_muted),
                            );
                        });
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            if widgets::secondary_button(ui, palette, "+ Adicionar").clicked() {
                                controller.dispatch(AppCommand::AddMusicToQueue {
                                    channel_id: active_id.clone(),
                                    track_id: Some(res.id.clone()),
                                    url: None,
                                });
                            }
                        });
                    });
                }
            }
        });

        ui.add_space(10.0);

        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal(|ui| {
                ui.label(RichText::new("🎛 Soundpad").strong());
                if ui.small_button("Carregar").clicked() {
                    controller.dispatch(AppCommand::LoadSoundpad);
                }
            });
            ui.add_space(4.0);
            ui.horizontal_wrapped(|ui| {
                for sound in &state.soundpad_sounds {
                    let label = match &sound.emoji {
                        Some(e) => format!("{e} {}", sound.label),
                        None => sound.label.clone(),
                    };
                    if widgets::secondary_button(ui, palette, &label).clicked() {
                        controller.dispatch(AppCommand::PlaySoundpad { sound_id: sound.id.clone() });
                    }
                }
            });
        });
    });
}

fn render_modals(
    ctx: &egui::Context,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    local: &mut SpacesViewState,
) {
    if local.show_create_group {
        egui::Window::new("Criar ou entrar em um espaço").collapsible(false).resizable(false).show(ctx, |ui| {
            ui.label(RichText::new("Criar novo espaço").strong());
            ui.add(TextEdit::singleline(&mut local.new_group_name).hint_text("Nome do espaço"));
            ui.add(TextEdit::singleline(&mut local.new_group_desc).hint_text("Descrição (opcional)"));
            if widgets::primary_button(ui, palette, "Criar espaço").clicked() && !local.new_group_name.trim().is_empty() {
                let desc = local.new_group_desc.trim().to_string();
                controller.dispatch(AppCommand::CreateGroup {
                    name: local.new_group_name.trim().to_string(),
                    description: if desc.is_empty() { None } else { Some(desc) },
                });
                local.new_group_name.clear();
                local.new_group_desc.clear();
                local.show_create_group = false;
            }
            ui.separator();
            ui.label(RichText::new("Entrar por convite").strong());
            ui.add(TextEdit::singleline(&mut local.join_invite_code).hint_text("Código de convite"));
            ui.horizontal(|ui| {
                if widgets::primary_button(ui, palette, "Entrar").clicked() && !local.join_invite_code.trim().is_empty() {
                    controller.dispatch(AppCommand::JoinGroupByInvite {
                        invite_code: local.join_invite_code.trim().to_string(),
                    });
                    local.join_invite_code.clear();
                    local.show_create_group = false;
                }
                if widgets::secondary_button(ui, palette, "Fechar").clicked() { local.show_create_group = false; }
            });
        });
    }

    if let Some(ch_type) = local.show_create_channel {
        let title = if ch_type == ChannelType::Voice { "Nova sala de voz" } else { "Novo canal de texto" };
        egui::Window::new(title).collapsible(false).resizable(false).show(ctx, |ui| {
            ui.add(TextEdit::singleline(&mut local.new_channel_name).hint_text("Nome do canal"));
            ui.horizontal(|ui| {
                if widgets::primary_button(ui, palette, "Criar").clicked() && !local.new_channel_name.trim().is_empty() {
                    if let Some(group_id) = state.selected_group_id.clone() {
                        controller.dispatch(AppCommand::CreateChannel {
                            group_id,
                            name: local.new_channel_name.trim().to_string(),
                            channel_type: ch_type,
                        });
                    }
                    local.new_channel_name.clear();
                    local.show_create_channel = None;
                }
                if widgets::secondary_button(ui, palette, "Cancelar").clicked() { local.show_create_channel = None; }
            });
        });
    }

    if local.show_space_settings {
        if let Some(group) = state.group_details.clone() {
            egui::Window::new(format!("Configurações: {}", group.name)).collapsible(false).show(ctx, |ui| {
                ui.label("Nome");
                ui.add(TextEdit::singleline(&mut local.edit_group_name));
                ui.label("Descrição");
                ui.add(TextEdit::singleline(&mut local.edit_group_desc));
                if widgets::primary_button(ui, palette, "Salvar espaço").clicked() {
                    controller.dispatch(AppCommand::UpdateGroup {
                        group_id: group.id.clone(),
                        name: Some(local.edit_group_name.trim().to_string()),
                        description: Some(local.edit_group_desc.trim().to_string()),
                        avatar_media_key: None,
                    });
                }
                ui.separator();
                ui.label(RichText::new("Membros").strong());
                for m in &state.group_members {
                    ui.horizontal(|ui| {
                        ui.label(&m.user.display_name);
                        if m.role != GroupRole::Owner {
                            let label = if m.restricted { "Liberar" } else { "Restringir" };
                            if ui.small_button(label).clicked() {
                                controller.dispatch(AppCommand::RestrictMember {
                                    group_id: group.id.clone(),
                                    member_id: m.user.id.clone(),
                                    restricted: !m.restricted,
                                });
                            }
                            if ui.small_button("Expulsar").clicked() {
                                controller.dispatch(AppCommand::KickMember {
                                    group_id: group.id.clone(),
                                    member_id: m.user.id.clone(),
                                });
                            }
                        }
                    });
                }
                ui.add_space(6.0);
                if widgets::secondary_button(ui, palette, "Fechar").clicked() { local.show_space_settings = false; }
            });
        }
    }
}

