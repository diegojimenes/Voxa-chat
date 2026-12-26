use egui::{
    Align, Color32, CornerRadius, Frame, Label, Layout, Margin, RichText, ScrollArea, Sense,
    Slider, Stroke, TextEdit, Ui, Vec2,
};
use voxa_application::{AppCommand, AppState, VoxaAppController};
use voxa_domain::{
    ChannelType, GroupRole, MessageAttachmentInput, MessageAttachmentType, MusicStatus,
    VOICE_MAX_PARTICIPANTS,
};

use crate::helpers::{
    avatar_color, format_duration, format_time_hhmm, guess_image_mime, initials_of,
    is_within_group_window, resolve_media_url,
};
use crate::icons::{self, paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{VoxaPalette, RADIUS_LG, RADIUS_MD, RADIUS_PILL, RADIUS_SM, RADIUS_XS};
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
    pub create_group_join_tab: bool,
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

#[allow(clippy::too_many_arguments)]
pub fn render_spaces_view(
    ctx: &egui::Context,
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut SpacesViewState,
) {
    render_modals(ctx, palette, state, controller, media_cache, local);

    if local.show_voice_stage && state.active_voice_channel_id.is_none() {
        local.show_voice_stage = false;
    }

    // Coluna 1: Rail de Espaços (64px fixo)
    egui::SidePanel::left("voxa_spaces_rail")
        .resizable(false)
        .exact_width(64.0)
        .show_separator_line(false)
        .frame(
            Frame::new()
                .fill(palette.bg_rail)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .inner_margin(Margin {
                    left: 6,
                    right: 6,
                    top: 10,
                    bottom: 10,
                }),
        )
        .show_inside(ui, |ui| {
            egui::TopBottomPanel::bottom("voxa_spaces_rail_footer")
                .show_separator_line(false)
                .frame(
                    Frame::new()
                        .fill(Color32::TRANSPARENT)
                        .inner_margin(Margin {
                            left: 0,
                            right: 0,
                            top: 8,
                            bottom: 0,
                        }),
                )
                .show_inside(ui, |ui| {
                    ui.separator();
                    ui.add_space(8.0);
                    ui.vertical_centered(|ui| {
                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::Plus,
                            Vec2::splat(38.0),
                            palette.accent_text,
                            palette.accent_soft,
                            palette.accent_soft,
                            Some(palette.accent),
                            CornerRadius::same(RADIUS_PILL),
                            "Criar novo espaço",
                        )
                        .clicked()
                        {
                            local.create_group_join_tab = false;
                            local.show_create_group = true;
                        }
                        ui.add_space(6.0);
                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::Key,
                            Vec2::splat(38.0),
                            palette.text_secondary,
                            palette.bg_control,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            "Entrar por código de convite",
                        )
                        .clicked()
                        {
                            local.create_group_join_tab = true;
                            local.show_create_group = true;
                        }
                    });
                });

            egui::CentralPanel::default()
                .frame(Frame::new().fill(Color32::TRANSPARENT))
                .show_inside(ui, |ui| {
                    ScrollArea::vertical()
                        .id_salt("spaces_rail_scroll")
                        .show(ui, |ui| {
                            for group in &state.groups {
                                let is_selected =
                                    state.selected_group_id.as_deref() == Some(group.id.as_str());
                                if widgets::space_rail_button(
                                    ui,
                                    palette,
                                    &initials_of(&group.name),
                                    is_selected,
                                    &group.name,
                                )
                                .clicked()
                                {
                                    controller.dispatch(AppCommand::SelectGroup(group.id.clone()));
                                }
                                ui.add_space(6.0);
                            }
                        });
                });
        });

    // Coluna 2: Sidebar de Canais e Salas de Voz (256px+, zero recorte)
    egui::SidePanel::left("voxa_channels_sidebar")
        .resizable(true)
        .default_width(256.0)
        .min_width(252.0)
        .max_width(310.0)
        .show_separator_line(false)
        .frame(
            Frame::new()
                .fill(palette.bg_sidebar)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .inner_margin(Margin::same(12)),
        )
        .show_inside(ui, |ui| {
            render_channels_sidebar(ui, palette, state, controller, media_cache, local);
        });

    // Coluna 3: Área Principal — Portal do Palco de Voz & Música (quando expandido) OU Chat Principal
    let stage_open = local.show_voice_stage && state.active_voice_channel_id.is_some();
    if stage_open && ctx.input(|i| i.key_pressed(egui::Key::Escape)) {
        local.show_voice_stage = false;
    }

    egui::CentralPanel::default()
        .frame(widgets::panel_surface_frame(palette).outer_margin(Margin::same(10)))
        .show_inside(ui, |ui| {
            if local.show_voice_stage && state.active_voice_channel_id.is_some() {
                render_voice_stage_portal(ui, palette, state, controller, media_cache, local);
            } else {
                render_channel_chat(ui, palette, state, controller, media_cache, local);
            }
        });
}

fn render_channels_sidebar(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut SpacesViewState,
) {
    let Some(group) = state.group_details.as_ref() else {
        ui.vertical_centered(|ui| {
            ui.add_space(28.0);
            ui.label(RichText::new("Nenhum espaço selecionado").color(palette.text_muted));
            ui.add_space(10.0);
            if widgets::primary_button(ui, palette, "Criar ou entrar").clicked() {
                local.create_group_join_tab = false;
                local.show_create_group = true;
            }
        });
        return;
    };

    // Linha 1: Identidade
    widgets::row_rtl(ui, |ui| {
        if group.my_role == GroupRole::Owner {
            if icons::icon_button(
                ui,
                palette,
                VoxaIcon::Settings,
                26.0,
                "Configurar espaço",
                false,
            )
            .clicked()
            {
                local.edit_group_name = group.name.clone();
                local.edit_group_desc = group.description.clone().unwrap_or_default();
                local.show_space_settings = true;
            }
            widgets::status_badge(ui, "Dono", palette.accent_text, palette.accent_soft);
        }
        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
            ui.add(
                Label::new(
                    RichText::new(&group.name)
                        .size(15.0)
                        .strong()
                        .color(palette.text_primary),
                )
                .truncate(),
            )
            .on_hover_text(&group.name);
        });
    });

    ui.add_space(8.0);

    // Linha 2: Box de Convite compacto
    Frame::new()
        .fill(palette.bg_control)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(RADIUS_SM))
        .inner_margin(Margin::symmetric(8, 5))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            widgets::row_rtl(ui, |ui| {
                if group.my_role == GroupRole::Owner
                    && icons::icon_button(
                        ui,
                        palette,
                        VoxaIcon::Refresh,
                        24.0,
                        "Gerar novo código",
                        false,
                    )
                    .clicked()
                {
                    controller.dispatch(AppCommand::RegenerateInvite {
                        group_id: group.id.clone(),
                    });
                }
                if icons::icon_button(
                    ui,
                    palette,
                    VoxaIcon::Copy,
                    24.0,
                    "Copiar código de convite",
                    false,
                )
                .clicked()
                {
                    ui.ctx().copy_text(group.invite_code.clone());
                }
                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                    ui.spacing_mut().item_spacing.x = 4.0;
                    ui.label(
                        RichText::new("Convite:")
                            .size(11.5)
                            .color(palette.text_muted),
                    );
                    ui.add(
                        Label::new(
                            RichText::new(&group.invite_code)
                                .monospace()
                                .strong()
                                .color(palette.accent_text),
                        )
                        .truncate(),
                    )
                    .on_hover_text(&group.invite_code);
                });
            });
        });

    ui.add_space(10.0);
    ui.separator();

    ScrollArea::vertical()
        .id_salt("channels_sidebar_scroll")
        .show(ui, |ui| {
            ui.add_space(8.0);
            if let Some(resp) = widgets::section_header(ui, palette, "CONVERSAS", Some("+ Canal")) {
                if resp.clicked() {
                    local.new_channel_name.clear();
                    local.show_create_channel = Some(ChannelType::Text);
                }
            }
            ui.add_space(4.0);

            for channel in state
                .channels
                .iter()
                .filter(|c| c.channel_type == ChannelType::Text)
            {
                let selected = !local.show_voice_stage
                    && state.selected_text_channel_id.as_deref() == Some(channel.id.as_str());
                if widgets::channel_row_button(ui, palette, &channel.name, selected).clicked() {
                    local.show_voice_stage = false;
                    controller.dispatch(AppCommand::SelectTextChannel(channel.id.clone()));
                }
                ui.add_space(2.0);
            }

            ui.add_space(14.0);
            if let Some(resp) = widgets::section_header(ui, palette, "SALAS DE VOZ", Some("+ Voz"))
            {
                if resp.clicked() {
                    local.new_channel_name.clear();
                    local.show_create_channel = Some(ChannelType::Voice);
                }
            }
            ui.add_space(6.0);

            for channel in state
                .channels
                .iter()
                .filter(|c| c.channel_type == ChannelType::Voice)
            {
                let is_active =
                    state.active_voice_channel_id.as_deref() == Some(channel.id.as_str());
                let room_state = state.voice_room(&channel.id);
                let participants = room_state.map(|r| r.participants.as_slice()).unwrap_or(&[]);
                let count = if !participants.is_empty() {
                    participants.len() as u32
                } else {
                    channel.active_voice_count
                };
                let max_p = channel.max_participants.unwrap_or(VOICE_MAX_PARTICIPANTS);

                widgets::voice_card_frame(palette, is_active).show(ui, |ui| {
                    ui.set_width(ui.available_width());

                    widgets::row_rtl(ui, |ui| {
                        let (fg, bg) = if is_active {
                            (palette.success, palette.success_bg)
                        } else {
                            (palette.text_secondary, palette.bg_surface)
                        };
                        widgets::status_badge(ui, &format!("{count}/{max_p}"), fg, bg);

                        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                            let (icon_rect, _) =
                                ui.allocate_exact_size(Vec2::splat(15.0), Sense::hover());
                            let icon_color = if is_active {
                                palette.success
                            } else {
                                palette.text_secondary
                            };
                            paint_icon(ui.painter(), icon_rect, VoxaIcon::Speaker, icon_color);
                            ui.add(
                                Label::new(
                                    RichText::new(&channel.name)
                                        .size(13.5)
                                        .strong()
                                        .color(palette.text_primary),
                                )
                                .truncate(),
                            )
                            .on_hover_text(&channel.name);
                        });
                    });

                    for p in participants {
                        ui.add_space(4.0);
                        ui.horizontal(|ui| {
                            media_cache.show_avatar(
                                ui,
                                palette,
                                p.avatar_url.as_deref(),
                                &initials_of(&p.display_name),
                                avatar_color(&p.user_id),
                                20.0,
                                &state.preferences.api_base_url,
                                state.access_token.as_deref(),
                            );
                            ui.add(
                                Label::new(
                                    RichText::new(&p.display_name)
                                        .size(12.5)
                                        .color(palette.text_secondary),
                                )
                                .truncate(),
                            );
                            if p.muted {
                                let (r, _) =
                                    ui.allocate_exact_size(Vec2::splat(13.0), Sense::hover());
                                paint_icon(ui.painter(), r, VoxaIcon::MicOff, palette.danger);
                            }
                            if p.speaking {
                                let (r, _) =
                                    ui.allocate_exact_size(Vec2::splat(8.0), Sense::hover());
                                ui.painter().circle_filled(r.center(), 3.5, palette.success);
                            }
                        });
                    }

                    ui.add_space(8.0);
                    if is_active {
                        let btn_label = if local.show_voice_stage {
                            "Recolher palco"
                        } else {
                            "Abrir palco"
                        };
                        if widgets::secondary_pill_full_width(ui, palette, btn_label).clicked() {
                            local.show_voice_stage = !local.show_voice_stage;
                        }
                    } else if widgets::primary_pill_full_width(ui, palette, "Entrar").clicked() {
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
    media_cache: &RemoteImageCache,
    local: &mut SpacesViewState,
) {
    let Some(channel_id) = state.selected_text_channel_id.clone() else {
        ui.centered_and_justified(|ui| {
            ui.label(
                RichText::new("Selecione um canal de texto para conversar.")
                    .size(15.0)
                    .color(palette.text_muted),
            );
        });
        return;
    };

    let channel_name = state
        .channels
        .iter()
        .find(|c| c.id == channel_id)
        .map(|c| c.name.as_str())
        .unwrap_or("geral");

    // Zona 1: Header do Chat (52px) — sem botão Voz & Música
    egui::TopBottomPanel::top("chat_header")
        .exact_height(52.0)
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
                .inner_margin(Margin::symmetric(16, 10)),
        )
        .show_inside(ui, |ui| {
            ui.horizontal(|ui| {
                let (hash_rect, _) = ui.allocate_exact_size(Vec2::splat(16.0), Sense::hover());
                paint_icon(ui.painter(), hash_rect, VoxaIcon::Hash, palette.accent);
                ui.label(
                    RichText::new(channel_name)
                        .size(15.5)
                        .strong()
                        .color(palette.text_primary),
                );

                widgets::row_rtl(ui, |ui| {
                    if let Some(group) = &state.group_details {
                        if widgets::icon_text_button(
                            ui,
                            palette,
                            VoxaIcon::Users,
                            "Membros",
                            local.show_space_settings,
                        )
                        .clicked()
                        {
                            local.edit_group_name = group.name.clone();
                            local.edit_group_desc = group.description.clone().unwrap_or_default();
                            local.show_space_settings = !local.show_space_settings;
                        }
                    }
                });
            });
        });

    // Zona 2: Composer fixado no rodapé (declarado ANTES do CentralPanel!)
    egui::TopBottomPanel::bottom("chat_composer")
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
            if local.show_gif_picker {
                Frame::new()
                    .fill(palette.bg_surface_alt)
                    .stroke(Stroke::new(1.0_f32, palette.border))
                    .corner_radius(CornerRadius::same(RADIUS_SM))
                    .inner_margin(Margin::same(10))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.horizontal(|ui| {
                            let search_resp = ui.add_sized(
                                Vec2::new((ui.available_width() - 110.0).max(120.0), 30.0),
                                TextEdit::singleline(&mut local.gif_query)
                                    .hint_text("Buscar GIFs..."),
                            );
                            let enter = search_resp.lost_focus()
                                && ui.input(|i| i.key_pressed(egui::Key::Enter));
                            if enter || widgets::primary_button(ui, palette, "Buscar").clicked() {
                                controller.dispatch(AppCommand::SearchGifs {
                                    query: local.gif_query.clone(),
                                    limit: Some(12),
                                });
                            }
                            if icons::icon_button(
                                ui,
                                palette,
                                VoxaIcon::Close,
                                26.0,
                                "Fechar GIFs",
                                false,
                            )
                            .clicked()
                            {
                                local.show_gif_picker = false;
                            }
                        });
                        ui.add_space(6.0);
                        ScrollArea::horizontal()
                            .id_salt("gif_picker_scroll")
                            .max_height(104.0)
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    for gif in &state.gif_results {
                                        let preview = if gif.preview_url.is_empty() {
                                            &gif.url
                                        } else {
                                            &gif.preview_url
                                        };
                                        let resp = media_cache
                                            .show_media(
                                                ui,
                                                palette,
                                                preview,
                                                &state.preferences.api_base_url,
                                                state.access_token.as_deref(),
                                                Vec2::new(112.0, 86.0),
                                                CornerRadius::same(RADIUS_XS),
                                                true,
                                                Some("GIF"),
                                            )
                                            .interact(Sense::click())
                                            .on_hover_text(&gif.title);
                                        if resp.clicked() {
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
                ui.add_space(8.0);
            }

            if local.show_sticker_picker {
                Frame::new()
                    .fill(palette.bg_surface_alt)
                    .stroke(Stroke::new(1.0_f32, palette.border))
                    .corner_radius(CornerRadius::same(RADIUS_SM))
                    .inner_margin(Margin::same(10))
                    .show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        widgets::row_rtl(ui, |ui| {
                            if icons::icon_button(
                                ui,
                                palette,
                                VoxaIcon::Close,
                                24.0,
                                "Fechar figurinhas",
                                false,
                            )
                            .clicked()
                            {
                                local.show_sticker_picker = false;
                            }
                            if icons::icon_button(
                                ui,
                                palette,
                                VoxaIcon::Refresh,
                                24.0,
                                "Atualizar figurinhas",
                                false,
                            )
                            .clicked()
                            {
                                controller.dispatch(AppCommand::LoadStickers);
                            }
                            ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                ui.label(
                                    RichText::new("Figurinhas")
                                        .strong()
                                        .color(palette.text_primary),
                                );
                            });
                        });
                        ui.add_space(6.0);
                        ScrollArea::horizontal()
                            .id_salt("sticker_picker_scroll")
                            .max_height(84.0)
                            .show(ui, |ui| {
                                ui.horizontal(|ui| {
                                    for pack in &state.sticker_packs {
                                        for st in &pack.stickers {
                                            let url = resolve_media_url(
                                                &state.preferences.api_base_url,
                                                &st.url,
                                            );
                                            let resp = media_cache
                                                .show_media(
                                                    ui,
                                                    palette,
                                                    &url,
                                                    &state.preferences.api_base_url,
                                                    state.access_token.as_deref(),
                                                    Vec2::new(68.0, 68.0),
                                                    CornerRadius::same(RADIUS_XS),
                                                    false,
                                                    None,
                                                )
                                                .interact(Sense::click())
                                                .on_hover_text(&st.label);
                                            if resp.clicked() {
                                                controller.dispatch(
                                                    AppCommand::SendChannelMessage {
                                                        channel_id: channel_id.clone(),
                                                        content: String::new(),
                                                        attachment: Some(
                                                            MessageAttachmentInput::Sticker {
                                                                sticker_id: st.id.clone(),
                                                            },
                                                        ),
                                                    },
                                                );
                                                local.show_sticker_picker = false;
                                            }
                                        }
                                    }
                                });
                            });
                    });
                ui.add_space(8.0);
            }

            let input_id = ui.make_persistent_id(("chat_composer_input", &channel_id));
            let has_focus = ui.memory(|m| m.has_focus(input_id));
            let composer_stroke = if has_focus {
                Stroke::new(1.5_f32, palette.accent)
            } else {
                Stroke::new(1.0_f32, palette.border_strong)
            };

            Frame::new()
                .fill(palette.bg_input)
                .stroke(composer_stroke)
                .corner_radius(CornerRadius::same(22))
                .inner_margin(Margin::symmetric(10, 6))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal(|ui| {
                        ui.spacing_mut().item_spacing.x = 6.0;

                        if icons::icon_button(
                            ui,
                            palette,
                            VoxaIcon::Paperclip,
                            30.0,
                            "Anexar imagem ou arquivo",
                            false,
                        )
                        .clicked()
                        {
                            if let Some(path) = rfd::FileDialog::new()
                                .add_filter("Imagens", &["png", "jpg", "jpeg", "webp", "gif"])
                                .pick_file()
                            {
                                if let Ok(bytes) = std::fs::read(&path) {
                                    let file_name = path
                                        .file_name()
                                        .and_then(|n| n.to_str())
                                        .unwrap_or("image.png")
                                        .to_string();
                                    let mime_type = guess_image_mime(&file_name).to_string();
                                    controller.dispatch(AppCommand::UploadChatMedia {
                                        file_name,
                                        mime_type,
                                        bytes,
                                    });
                                }
                            }
                        }

                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::Gif,
                            Vec2::new(34.0, 30.0),
                            if local.show_gif_picker {
                                palette.accent_text
                            } else {
                                palette.text_secondary
                            },
                            if local.show_gif_picker {
                                palette.accent_soft
                            } else {
                                Color32::TRANSPARENT
                            },
                            palette.bg_control_hover,
                            if local.show_gif_picker {
                                Some(palette.accent)
                            } else {
                                None
                            },
                            CornerRadius::same(RADIUS_XS),
                            "Buscar GIF",
                        )
                        .clicked()
                        {
                            local.show_gif_picker = !local.show_gif_picker;
                            local.show_sticker_picker = false;
                        }

                        if icons::icon_button(
                            ui,
                            palette,
                            VoxaIcon::Smile,
                            30.0,
                            "Figurinhas e emojis",
                            local.show_sticker_picker,
                        )
                        .clicked()
                        {
                            local.show_sticker_picker = !local.show_sticker_picker;
                            local.show_gif_picker = false;
                            if state.sticker_packs.is_empty() {
                                controller.dispatch(AppCommand::LoadStickers);
                            }
                        }

                        let text_w = (ui.available_width() - 40.0).max(100.0);
                        let input_resp = ui.add_sized(
                            Vec2::new(text_w, 30.0),
                            TextEdit::singleline(&mut local.message_input)
                                .id(input_id)
                                .frame(false)
                                .hint_text(format!("Mensagem em #{channel_name}")),
                        );

                        let send_enter = input_resp.lost_focus()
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

                        if (send_enter || send_click) && can_send {
                            controller.dispatch(AppCommand::SendChannelMessage {
                                channel_id: channel_id.clone(),
                                content: local.message_input.trim().to_string(),
                                attachment: None,
                            });
                            local.message_input.clear();
                            input_resp.request_focus();
                        }
                    });
                });
        });

    // Zona 3: Lista de Mensagens Editoriais
    let my_user_id = state.current_user.as_ref().map(|u| u.id.as_str());
    let messages = state
        .channel_messages
        .get(&channel_id)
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
                .id_salt(("channel_messages", &channel_id))
                .auto_shrink([false, false])
                .stick_to_bottom(true)
                .show(ui, |ui| {
                    if messages.is_empty() {
                        ui.add_space(28.0);
                        ui.vertical_centered(|ui| {
                            ui.label(
                                RichText::new(format!("Bem-vindo a #{channel_name}"))
                                    .size(16.0)
                                    .strong()
                                    .color(palette.text_primary),
                            );
                            ui.add_space(4.0);
                            ui.label(
                                RichText::new("Envie a primeira mensagem para iniciar a conversa.")
                                    .color(palette.text_muted),
                            );
                        });
                        return;
                    }

                    for (idx, msg) in messages.iter().enumerate() {
                        let is_mine = my_user_id == Some(msg.author.id.as_str());
                        let grouped = idx > 0
                            && messages[idx - 1].author.id == msg.author.id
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
                                    msg.author.avatar_url.as_deref(),
                                    &initials_of(&msg.author.display_name),
                                    avatar_color(&msg.author.id),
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
                                                "Apagar mensagem",
                                                false,
                                            )
                                            .clicked()
                                            {
                                                controller.dispatch(
                                                    AppCommand::DeleteChannelMessage {
                                                        channel_id: channel_id.clone(),
                                                        message_id: msg.id.clone(),
                                                    },
                                                );
                                            }
                                            if icons::icon_button(
                                                ui,
                                                palette,
                                                VoxaIcon::Edit,
                                                22.0,
                                                "Editar mensagem",
                                                false,
                                            )
                                            .clicked()
                                            {
                                                local.editing_message_id = Some(msg.id.clone());
                                                local.editing_message_text = msg.content.clone();
                                            }
                                        }

                                        ui.with_layout(
                                            Layout::left_to_right(Align::Center),
                                            |ui| {
                                                ui.spacing_mut().item_spacing.x = 6.0;
                                                ui.label(
                                                    RichText::new(&msg.author.display_name)
                                                        .size(13.5)
                                                        .strong()
                                                        .color(palette.text_primary),
                                                );
                                                ui.label(
                                                    RichText::new(format!(
                                                        "@{}",
                                                        msg.author.username
                                                    ))
                                                    .size(12.0)
                                                    .color(palette.text_muted),
                                                );
                                                if !time_str.is_empty() {
                                                    ui.label(
                                                        RichText::new(&time_str)
                                                            .size(11.5)
                                                            .color(palette.text_muted),
                                                    );
                                                }
                                                if msg.edited_at.is_some() {
                                                    ui.label(
                                                        RichText::new("(editada)")
                                                            .size(11.0)
                                                            .color(palette.text_muted),
                                                    );
                                                }
                                            },
                                        );
                                    });
                                }

                                if local.editing_message_id.as_deref() == Some(msg.id.as_str()) {
                                    ui.add_space(4.0);
                                    ui.horizontal(|ui| {
                                        let edit_w = (ui.available_width() - 150.0).max(120.0);
                                        ui.add_sized(
                                            Vec2::new(edit_w, 30.0),
                                            TextEdit::singleline(&mut local.editing_message_text),
                                        );
                                        if widgets::primary_button(ui, palette, "Salvar").clicked()
                                        {
                                            controller.dispatch(AppCommand::EditChannelMessage {
                                                channel_id: channel_id.clone(),
                                                message_id: msg.id.clone(),
                                                content: local.editing_message_text.clone(),
                                            });
                                            local.editing_message_id = None;
                                        }
                                        if widgets::secondary_button(ui, palette, "Cancelar")
                                            .clicked()
                                        {
                                            local.editing_message_id = None;
                                        }
                                    });
                                } else if !msg.content.is_empty() {
                                    ui.horizontal_top(|ui| {
                                        let text_w = if grouped && is_mine {
                                            (ui.available_width() - 52.0).max(80.0)
                                        } else {
                                            ui.available_width()
                                        };
                                        ui.allocate_ui_with_layout(
                                            Vec2::new(text_w, 0.0),
                                            Layout::top_down(Align::LEFT),
                                            |ui| {
                                                ui.add(
                                                    Label::new(
                                                        RichText::new(&msg.content)
                                                            .size(14.0)
                                                            .color(palette.text_primary),
                                                    )
                                                    .wrap(),
                                                );
                                            },
                                        );
                                        if grouped && is_mine {
                                            ui.with_layout(
                                                Layout::right_to_left(Align::Min),
                                                |ui| {
                                                    if icons::icon_button(
                                                        ui,
                                                        palette,
                                                        VoxaIcon::Trash,
                                                        20.0,
                                                        "Apagar",
                                                        false,
                                                    )
                                                    .clicked()
                                                    {
                                                        controller.dispatch(
                                                            AppCommand::DeleteChannelMessage {
                                                                channel_id: channel_id.clone(),
                                                                message_id: msg.id.clone(),
                                                            },
                                                        );
                                                    }
                                                    if icons::icon_button(
                                                        ui,
                                                        palette,
                                                        VoxaIcon::Edit,
                                                        20.0,
                                                        "Editar",
                                                        false,
                                                    )
                                                    .clicked()
                                                    {
                                                        local.editing_message_id =
                                                            Some(msg.id.clone());
                                                        local.editing_message_text =
                                                            msg.content.clone();
                                                    }
                                                },
                                            );
                                        }
                                    });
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
                                                AppCommand::ToggleChannelReaction {
                                                    channel_id: channel_id.clone(),
                                                    message_id: msg.id.clone(),
                                                    emoji: r.emoji.clone(),
                                                },
                                            );
                                        }
                                    }

                                    let menu_id = ui.make_persistent_id(("react_menu", &msg.id));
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
                                                            AppCommand::ToggleChannelReaction {
                                                                channel_id: channel_id.clone(),
                                                                message_id: msg.id.clone(),
                                                                emoji: emoji.to_string(),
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
}

/// Portal Central do Palco de Voz & Música (fiel à experiência web/Tauri).
fn render_voice_stage_portal(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut SpacesViewState,
) {
    let Some(active_id) = state.active_voice_channel_id.clone() else {
        return;
    };
    let channel = state.channels.iter().find(|c| c.id == active_id);
    let room_name = channel.map(|c| c.name.as_str()).unwrap_or("Sala de Voz");
    let max_p = channel
        .and_then(|c| c.max_participants)
        .unwrap_or(VOICE_MAX_PARTICIPANTS);
    let participants = state
        .voice_room(&active_id)
        .map(|r| r.participants.as_slice())
        .unwrap_or(&[]);
    let count = participants.len().max(1) as u32;
    let my_user_id = state.current_user.as_ref().map(|u| u.id.as_str());

    // Cabeçalho do Portal
    egui::TopBottomPanel::top("voice_stage_header")
        .exact_height(52.0)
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
                .inner_margin(Margin::symmetric(16, 10)),
        )
        .show_inside(ui, |ui| {
            widgets::row_rtl(ui, |ui| {
                if widgets::danger_solid_pill(ui, palette, "Sair").clicked() {
                    local.show_voice_stage = false;
                    controller.dispatch(AppCommand::LeaveVoiceRoom);
                }
                if widgets::secondary_button(ui, palette, "Recolher").clicked() {
                    local.show_voice_stage = false;
                }

                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                    let (r, _) = ui.allocate_exact_size(Vec2::splat(16.0), Sense::hover());
                    paint_icon(ui.painter(), r, VoxaIcon::Speaker, palette.success);
                    ui.label(
                        RichText::new(room_name)
                            .size(15.5)
                            .strong()
                            .color(palette.text_primary),
                    );
                    widgets::status_badge(
                        ui,
                        &format!("{count}/{max_p}"),
                        palette.success,
                        palette.success_bg,
                    );
                });
            });
        });

    // Coluna Direita Interna (~40%, máx 380px): Portal Voxa Música
    let music_col_w = (ui.available_width() * 0.38).clamp(280.0, 380.0);
    egui::SidePanel::right("voice_stage_music_col")
        .resizable(false)
        .exact_width(music_col_w)
        .show_separator_line(false)
        .frame(
            Frame::new()
                .fill(palette.bg_surface)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .inner_margin(Margin::same(14)),
        )
        .show_inside(ui, |ui| {
            ScrollArea::vertical()
                .id_salt("voice_stage_music_scroll")
                .show(ui, |ui| {
                    render_music_portal_card(
                        ui,
                        palette,
                        state,
                        controller,
                        media_cache,
                        local,
                        &active_id,
                    );
                });
        });

    // Coluna Principal Esquerda (~60%): Grade de Participantes + Controles + Soundpad
    egui::CentralPanel::default()
        .frame(
            Frame::new()
                .fill(palette.bg_surface)
                .inner_margin(Margin::same(16)),
        )
        .show_inside(ui, |ui| {
            ScrollArea::vertical()
                .id_salt("voice_stage_main_scroll")
                .show(ui, |ui| {
                    if let Some(err) = &state.voice_error {
                        widgets::alert_banner(ui, palette, err, true);
                        ui.add_space(10.0);
                    }

                    // Barra de áudio local + medidor limpo
                    Frame::new()
                        .fill(palette.bg_surface_alt)
                        .stroke(Stroke::new(1.0_f32, palette.border))
                        .corner_radius(CornerRadius::same(RADIUS_MD))
                        .inner_margin(Margin::symmetric(14, 10))
                        .show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.horizontal(|ui| {
                                let mic_icon = if state.muted {
                                    VoxaIcon::MicOff
                                } else {
                                    VoxaIcon::Mic
                                };
                                let mic_lbl = if state.muted { "Mutado" } else { "Microfone" };
                                if widgets::icon_text_button(
                                    ui,
                                    palette,
                                    mic_icon,
                                    mic_lbl,
                                    state.muted,
                                )
                                .clicked()
                                {
                                    controller.dispatch(AppCommand::ToggleMute);
                                }

                                let deaf_icon = if state.deafened {
                                    VoxaIcon::HeadphonesOff
                                } else {
                                    VoxaIcon::Headphones
                                };
                                let deaf_lbl = if state.deafened {
                                    "Sem áudio"
                                } else {
                                    "Áudio"
                                };
                                if widgets::icon_text_button(
                                    ui,
                                    palette,
                                    deaf_icon,
                                    deaf_lbl,
                                    state.deafened,
                                )
                                .clicked()
                                {
                                    controller.dispatch(AppCommand::ToggleDeafen);
                                }

                                let noise_mode = state.preferences.noise_suppression_mode;
                                let noise_lbl = format!("Ruído: {}", noise_mode.label_pt());
                                let noise_active = noise_mode != voxa_domain::NoiseSuppressionMode::Off;
                                let noise_btn = egui::Button::new(
                                    RichText::new(noise_lbl).size(12.0).color(if noise_active {
                                        palette.accent_text
                                    } else {
                                        palette.text_secondary
                                    }),
                                )
                                .fill(if noise_active {
                                    palette.accent_soft
                                } else {
                                    palette.bg_control
                                })
                                .stroke(Stroke::new(
                                    1.0_f32,
                                    if noise_active {
                                        palette.accent
                                    } else {
                                        palette.border
                                    },
                                ))
                                .corner_radius(CornerRadius::same(RADIUS_MD));
                                if ui
                                    .add(noise_btn)
                                    .on_hover_text(
                                        "Supressor de ruído DSP nativo (clique para alternar: Forte / Padrão / Off)",
                                    )
                                    .clicked()
                                {
                                    controller.dispatch(AppCommand::SetNoiseSuppression(
                                        noise_mode.next(),
                                    ));
                                }

                                ui.add_space(12.0);
                                widgets::mic_level_bar(ui, palette, state.input_level);
                            });
                        });

                    ui.add_space(16.0);
                    ui.label(
                        RichText::new("PARTICIPANTES")
                            .size(11.5)
                            .strong()
                            .color(palette.text_muted),
                    );
                    ui.add_space(8.0);

                    // Grade de Participantes (tiles limpos com avatar 56px)
                    let cols = if ui.available_width() >= 540.0 { 3 } else { 2 };
                    let gap = 10.0;
                    let tile_w = ((ui.available_width() - gap * (cols as f32 - 1.0)) / cols as f32)
                        .max(150.0);

                    if participants.is_empty() {
                        ui.label(
                            RichText::new("Conectando à sala de voz...").color(palette.text_muted),
                        );
                    } else {
                        egui::Grid::new("voice_stage_participants_grid")
                            .num_columns(cols)
                            .spacing(Vec2::splat(gap))
                            .show(ui, |ui| {
                                for (idx, p) in participants.iter().enumerate() {
                                    let is_self = my_user_id == Some(p.user_id.as_str());
                                    let tile_border = if p.speaking {
                                        Stroke::new(1.5_f32, palette.success)
                                    } else {
                                        Stroke::new(1.0_f32, palette.border)
                                    };
                                    Frame::new()
                                        .fill(palette.bg_control)
                                        .stroke(tile_border)
                                        .corner_radius(CornerRadius::same(RADIUS_MD))
                                        .inner_margin(Margin::same(14))
                                        .show(ui, |ui| {
                                            ui.set_width((tile_w - 28.0).max(110.0));
                                            ui.vertical_centered(|ui| {
                                                let av = media_cache.show_avatar(
                                                    ui,
                                                    palette,
                                                    p.avatar_url.as_deref(),
                                                    &initials_of(&p.display_name),
                                                    avatar_color(&p.user_id),
                                                    56.0,
                                                    &state.preferences.api_base_url,
                                                    state.access_token.as_deref(),
                                                );
                                                if p.speaking {
                                                    ui.painter().circle_stroke(
                                                        av.rect.center(),
                                                        30.5,
                                                        Stroke::new(2.5_f32, palette.success),
                                                    );
                                                }
                                                ui.add_space(8.0);
                                                let name_label = if is_self {
                                                    format!("{} (você)", p.display_name)
                                                } else {
                                                    p.display_name.clone()
                                                };
                                                ui.add(
                                                    Label::new(
                                                        RichText::new(&name_label)
                                                            .size(13.5)
                                                            .strong()
                                                            .color(palette.text_primary),
                                                    )
                                                    .truncate(),
                                                );

                                                // Badges de mudo / ensurdecido
                                                if p.muted || p.deafened {
                                                    ui.add_space(4.0);
                                                    ui.horizontal(|ui| {
                                                        if p.muted {
                                                            widgets::status_badge(
                                                                ui,
                                                                "Mutado",
                                                                palette.danger,
                                                                palette.danger_bg,
                                                            );
                                                        }
                                                        if p.deafened {
                                                            widgets::status_badge(
                                                                ui,
                                                                "Sem áudio",
                                                                palette.warning,
                                                                palette.warning_bg,
                                                            );
                                                        }
                                                    });
                                                }

                                                // Slider de volume individual SOMENTE para participantes remotos
                                                if !is_self {
                                                    ui.add_space(6.0);
                                                    let mut vol = state
                                                        .preferences
                                                        .participant_volumes
                                                        .get(&p.user_id)
                                                        .copied()
                                                        .unwrap_or(1.0);
                                                    ui.horizontal(|ui| {
                                                        let (sr, _) = ui.allocate_exact_size(
                                                            Vec2::splat(13.0),
                                                            Sense::hover(),
                                                        );
                                                        paint_icon(
                                                            ui.painter(),
                                                            sr,
                                                            VoxaIcon::Speaker,
                                                            palette.text_muted,
                                                        );
                                                        if ui
                                                            .add_sized(
                                                                Vec2::new(86.0, 18.0),
                                                                Slider::new(&mut vol, 0.0..=2.0)
                                                                    .show_value(false),
                                                            )
                                                            .on_hover_text(format!(
                                                                "Volume: {}%",
                                                                (vol * 100.0).round() as u32
                                                            ))
                                                            .changed()
                                                        {
                                                            controller.dispatch(
                                                                AppCommand::SetParticipantVolume {
                                                                    user_id: p.user_id.clone(),
                                                                    volume: vol,
                                                                },
                                                            );
                                                        }
                                                    });
                                                }
                                            });
                                        });
                                    if (idx + 1) % cols == 0 {
                                        ui.end_row();
                                    }
                                }
                            });
                    }

                    ui.add_space(18.0);

                    // Soundpad organizado em grid limpo abaixo
                    widgets::card_frame(palette).show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        widgets::row_rtl(ui, |ui| {
                            if icons::icon_button(
                                ui,
                                palette,
                                VoxaIcon::Refresh,
                                24.0,
                                "Carregar sons",
                                false,
                            )
                            .clicked()
                            {
                                controller.dispatch(AppCommand::LoadSoundpad);
                            }
                            ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                let (r, _) =
                                    ui.allocate_exact_size(Vec2::splat(16.0), Sense::hover());
                                paint_icon(ui.painter(), r, VoxaIcon::Soundpad, palette.accent);
                                ui.label(
                                    RichText::new("Soundpad")
                                        .size(14.5)
                                        .strong()
                                        .color(palette.text_primary),
                                );
                            });
                        });

                        ui.add_space(8.0);
                        if state.soundpad_sounds.is_empty() {
                            ui.label(
                                RichText::new(
                                    "Clique em atualizar para carregar os sons do Soundpad.",
                                )
                                .size(12.5)
                                .color(palette.text_muted),
                            );
                        } else {
                            let sp_cols = if ui.available_width() >= 440.0 { 3 } else { 2 };
                            let sp_gap = 8.0;
                            let pad_w = ((ui.available_width() - sp_gap * (sp_cols as f32 - 1.0))
                                / sp_cols as f32)
                                .max(90.0);
                            egui::Grid::new("voxa_soundpad_portal_grid")
                                .num_columns(sp_cols)
                                .spacing(Vec2::splat(sp_gap))
                                .show(ui, |ui| {
                                    for (idx, sound) in state.soundpad_sounds.iter().enumerate() {
                                        let label = match &sound.emoji {
                                            Some(e) => format!("{e} {}", sound.label),
                                            None => sound.label.clone(),
                                        };
                                        let btn = ui
                                            .scope(|ui| {
                                                let v = ui.visuals_mut();
                                                v.widgets.inactive.weak_bg_fill =
                                                    palette.bg_control;
                                                v.widgets.inactive.bg_fill = palette.bg_control;
                                                v.widgets.inactive.bg_stroke =
                                                    Stroke::new(1.0_f32, palette.border);
                                                v.widgets.hovered.weak_bg_fill =
                                                    palette.bg_control_hover;
                                                v.widgets.hovered.bg_fill =
                                                    palette.bg_control_hover;
                                                v.widgets.hovered.bg_stroke =
                                                    Stroke::new(1.0_f32, palette.accent);

                                                ui.add_sized(
                                                    Vec2::new(pad_w, 34.0),
                                                    egui::Button::new(
                                                        RichText::new(&label)
                                                            .size(12.5)
                                                            .color(palette.text_primary),
                                                    )
                                                    .corner_radius(CornerRadius::same(RADIUS_SM))
                                                    .truncate(),
                                                )
                                            })
                                            .inner;
                                        if btn.clicked() {
                                            controller.dispatch(AppCommand::PlaySoundpad {
                                                sound_id: sound.id.clone(),
                                            });
                                        }
                                        if (idx + 1) % sp_cols == 0 {
                                            ui.end_row();
                                        }
                                    }
                                });
                        }
                    });
                });
        });
}

fn render_music_portal_card(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut SpacesViewState,
    active_id: &str,
) {
    widgets::row_rtl(ui, |ui| {
        let status_label = match state.music_state.as_ref().map(|m| m.status) {
            Some(MusicStatus::Playing) => "Tocando",
            Some(MusicStatus::Paused) => "Pausado",
            Some(MusicStatus::Loading) => "Carregando",
            _ => "Pronto",
        };
        let (fg, bg) = match state.music_state.as_ref().map(|m| m.status) {
            Some(MusicStatus::Playing) => (palette.success, palette.success_bg),
            _ => (palette.text_secondary, palette.bg_control),
        };
        widgets::status_badge(ui, status_label, fg, bg);

        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
            let (r, _) = ui.allocate_exact_size(Vec2::splat(16.0), Sense::hover());
            paint_icon(ui.painter(), r, VoxaIcon::Music, palette.accent);
            ui.label(
                RichText::new("Voxa Música")
                    .size(14.5)
                    .strong()
                    .color(palette.text_primary),
            );
        });
    });

    if let Some(err) = &state.music_error {
        ui.add_space(8.0);
        widgets::alert_banner(ui, palette, err, true);
    }

    if let Some(music) = &state.music_state {
        if let Some(track) = &music.current_track {
            ui.add_space(10.0);
            Frame::new()
                .fill(palette.bg_surface_alt)
                .stroke(Stroke::new(1.0_f32, palette.border))
                .corner_radius(CornerRadius::same(RADIUS_SM))
                .inner_margin(Margin::same(10))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal_top(|ui| {
                        if !track.thumbnail_url.is_empty() {
                            media_cache.show_media(
                                ui,
                                palette,
                                &track.thumbnail_url,
                                &state.preferences.api_base_url,
                                state.access_token.as_deref(),
                                Vec2::new(60.0, 60.0),
                                CornerRadius::same(RADIUS_XS),
                                true,
                                None,
                            );
                        }
                        ui.vertical(|ui| {
                            ui.add(
                                Label::new(
                                    RichText::new(&track.title)
                                        .size(13.0)
                                        .strong()
                                        .color(palette.text_primary),
                                )
                                .truncate(),
                            )
                            .on_hover_text(&track.title);
                            ui.label(
                                RichText::new(format!(
                                    "{} • {}",
                                    track.channel_name,
                                    format_duration(track.duration_sec)
                                ))
                                .size(11.5)
                                .color(palette.text_muted),
                            );
                        });
                    });

                    ui.add_space(8.0);
                    ui.horizontal(|ui| {
                        let play_icon = if music.status == MusicStatus::Playing {
                            VoxaIcon::Pause
                        } else {
                            VoxaIcon::Play
                        };
                        let play_tip = if music.status == MusicStatus::Playing {
                            "Pausar"
                        } else {
                            "Tocar"
                        };
                        if icons::icon_button_styled(
                            ui,
                            play_icon,
                            Vec2::splat(32.0),
                            Color32::WHITE,
                            palette.accent_solid,
                            palette.accent_hover,
                            None,
                            CornerRadius::same(RADIUS_PILL),
                            play_tip,
                        )
                        .clicked()
                        {
                            controller.dispatch(AppCommand::MusicPlayPause);
                        }

                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::SkipNext,
                            Vec2::splat(32.0),
                            palette.text_primary,
                            palette.bg_control,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            "Próxima faixa",
                        )
                        .clicked()
                        {
                            controller.dispatch(AppCommand::MusicSkip);
                        }

                        if icons::icon_button_styled(
                            ui,
                            VoxaIcon::Stop,
                            Vec2::splat(32.0),
                            palette.danger,
                            palette.danger_bg,
                            palette.bg_control_hover,
                            Some(palette.border),
                            CornerRadius::same(RADIUS_PILL),
                            "Parar música",
                        )
                        .clicked()
                        {
                            controller.dispatch(AppCommand::MusicStop);
                        }
                    });
                });
        } else {
            ui.add_space(8.0);
            ui.label(
                RichText::new("Nada tocando agora. Busque uma música ou cole um link do YouTube.")
                    .size(12.5)
                    .color(palette.text_muted),
            );
        }

        ui.add_space(8.0);
        let mut music_vol = state.preferences.music_volume;
        ui.horizontal(|ui| {
            let (r, _) = ui.allocate_exact_size(Vec2::splat(14.0), Sense::hover());
            paint_icon(ui.painter(), r, VoxaIcon::Speaker, palette.text_muted);
            if ui
                .add_sized(
                    Vec2::new(130.0, 18.0),
                    Slider::new(&mut music_vol, 0.0..=1.0).show_value(false),
                )
                .changed()
            {
                controller.dispatch(AppCommand::SetMusicVolume(music_vol));
            }
            ui.label(
                RichText::new(format!("{}%", (music_vol * 100.0).round() as u32))
                    .size(11.5)
                    .color(palette.text_muted),
            );
        });

        if !music.queue.is_empty() {
            ui.add_space(10.0);
            ui.label(
                RichText::new(format!("FILA ({})", music.queue.len()))
                    .size(11.0)
                    .strong()
                    .color(palette.text_muted),
            );
            ui.add_space(4.0);
            for item in &music.queue {
                widgets::row_rtl(ui, |ui| {
                    if icons::icon_button(
                        ui,
                        palette,
                        VoxaIcon::Close,
                        20.0,
                        "Remover da fila",
                        false,
                    )
                    .clicked()
                    {
                        controller.dispatch(AppCommand::MusicRemoveTrack {
                            track_id: item.id.clone(),
                        });
                    }
                    ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                        ui.add(
                            Label::new(
                                RichText::new(&item.title)
                                    .size(12.0)
                                    .color(palette.text_secondary),
                            )
                            .truncate(),
                        );
                    });
                });
            }
        }
    }

    ui.add_space(10.0);
    Frame::new()
        .fill(palette.bg_input)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(RADIUS_PILL))
        .inner_margin(Margin::symmetric(10, 4))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal(|ui| {
                let w = (ui.available_width() - 32.0).max(80.0);
                let resp = ui.add_sized(
                    Vec2::new(w, 24.0),
                    TextEdit::singleline(&mut local.music_query)
                        .frame(false)
                        .hint_text("Buscar no YouTube ou colar link..."),
                );
                let enter = resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter));
                if (enter
                    || icons::icon_button(
                        ui,
                        palette,
                        VoxaIcon::Search,
                        24.0,
                        "Buscar música",
                        false,
                    )
                    .clicked())
                    && !local.music_query.trim().is_empty()
                {
                    let q = local.music_query.trim().to_string();
                    if q.starts_with("http://") || q.starts_with("https://") {
                        controller.dispatch(AppCommand::AddMusicToQueue {
                            channel_id: active_id.to_string(),
                            track_id: None,
                            url: Some(q),
                        });
                    } else {
                        controller.dispatch(AppCommand::SearchMusic {
                            channel_id: active_id.to_string(),
                            query: q,
                        });
                    }
                }
            });
        });

    for res in &state.music_search_results {
        ui.add_space(6.0);
        widgets::row_rtl(ui, |ui| {
            if icons::icon_button_styled(
                ui,
                VoxaIcon::Plus,
                Vec2::splat(26.0),
                palette.accent_text,
                palette.accent_soft,
                palette.accent_soft,
                Some(palette.accent),
                CornerRadius::same(RADIUS_PILL),
                "Adicionar à fila",
            )
            .clicked()
            {
                controller.dispatch(AppCommand::AddMusicToQueue {
                    channel_id: active_id.to_string(),
                    track_id: Some(res.id.clone()),
                    url: None,
                });
            }
            ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                ui.vertical(|ui| {
                    ui.add(
                        Label::new(
                            RichText::new(&res.title)
                                .size(12.0)
                                .strong()
                                .color(palette.text_primary),
                        )
                        .truncate(),
                    );
                    ui.label(
                        RichText::new(format!(
                            "{} • {}",
                            res.channel_name,
                            format_duration(res.duration_sec)
                        ))
                        .size(11.0)
                        .color(palette.text_muted),
                    );
                });
            });
        });
    }
}

fn render_modals(
    ctx: &egui::Context,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut SpacesViewState,
) {
    if local.show_create_group {
        egui::Window::new("Espaços Voxa")
            .collapsible(false)
            .resizable(false)
            .default_width(360.0)
            .show(ctx, |ui| {
                ui.horizontal(|ui| {
                    if ui
                        .selectable_label(!local.create_group_join_tab, "Criar espaço")
                        .clicked()
                    {
                        local.create_group_join_tab = false;
                    }
                    if ui
                        .selectable_label(local.create_group_join_tab, "Entrar por convite")
                        .clicked()
                    {
                        local.create_group_join_tab = true;
                    }
                });
                ui.separator();
                ui.add_space(6.0);

                if !local.create_group_join_tab {
                    ui.label(RichText::new("Nome do espaço").color(palette.text_secondary));
                    ui.add_sized(
                        Vec2::new(ui.available_width(), 32.0),
                        TextEdit::singleline(&mut local.new_group_name)
                            .hint_text("Ex: Equipe Voxa"),
                    );
                    ui.add_space(6.0);
                    ui.label(RichText::new("Descrição (opcional)").color(palette.text_secondary));
                    ui.add_sized(
                        Vec2::new(ui.available_width(), 32.0),
                        TextEdit::singleline(&mut local.new_group_desc)
                            .hint_text("Sobre este espaço"),
                    );
                    ui.add_space(10.0);
                    ui.horizontal(|ui| {
                        if widgets::primary_button(ui, palette, "Criar espaço").clicked()
                            && !local.new_group_name.trim().is_empty()
                        {
                            let desc = local.new_group_desc.trim().to_string();
                            controller.dispatch(AppCommand::CreateGroup {
                                name: local.new_group_name.trim().to_string(),
                                description: if desc.is_empty() { None } else { Some(desc) },
                            });
                            local.new_group_name.clear();
                            local.new_group_desc.clear();
                            local.show_create_group = false;
                        }
                        if widgets::secondary_button(ui, palette, "Fechar").clicked() {
                            local.show_create_group = false;
                        }
                    });
                } else {
                    ui.label(RichText::new("Código de convite").color(palette.text_secondary));
                    ui.add_sized(
                        Vec2::new(ui.available_width(), 32.0),
                        TextEdit::singleline(&mut local.join_invite_code).hint_text("Ex: SB2BM3DV"),
                    );
                    ui.add_space(10.0);
                    ui.horizontal(|ui| {
                        if widgets::primary_button(ui, palette, "Entrar no espaço").clicked()
                            && !local.join_invite_code.trim().is_empty()
                        {
                            controller.dispatch(AppCommand::JoinGroupByInvite {
                                invite_code: local.join_invite_code.trim().to_string(),
                            });
                            local.join_invite_code.clear();
                            local.show_create_group = false;
                        }
                        if widgets::secondary_button(ui, palette, "Fechar").clicked() {
                            local.show_create_group = false;
                        }
                    });
                }
            });
    }

    if let Some(ch_type) = local.show_create_channel {
        let title = if ch_type == ChannelType::Voice {
            "Nova sala de voz"
        } else {
            "Novo canal de texto"
        };
        egui::Window::new(title)
            .collapsible(false)
            .resizable(false)
            .default_width(340.0)
            .show(ctx, |ui| {
                ui.add_sized(
                    Vec2::new(ui.available_width(), 32.0),
                    TextEdit::singleline(&mut local.new_channel_name).hint_text("Nome do canal"),
                );
                ui.add_space(10.0);
                ui.horizontal(|ui| {
                    if widgets::primary_button(ui, palette, "Criar").clicked()
                        && !local.new_channel_name.trim().is_empty()
                    {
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
                    if widgets::secondary_button(ui, palette, "Cancelar").clicked() {
                        local.show_create_channel = None;
                    }
                });
            });
    }

    if local.show_space_settings {
        if let Some(group) = state.group_details.clone() {
            egui::Window::new(format!("Espaço: {}", group.name))
                .collapsible(false)
                .default_width(380.0)
                .show(ctx, |ui| {
                    if group.my_role == GroupRole::Owner {
                        ui.label(RichText::new("Nome").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(ui.available_width(), 32.0),
                            TextEdit::singleline(&mut local.edit_group_name),
                        );
                        ui.add_space(6.0);
                        ui.label(RichText::new("Descrição").color(palette.text_secondary));
                        ui.add_sized(
                            Vec2::new(ui.available_width(), 32.0),
                            TextEdit::singleline(&mut local.edit_group_desc),
                        );
                        ui.add_space(8.0);
                        if widgets::primary_button(ui, palette, "Salvar alterações").clicked() {
                            controller.dispatch(AppCommand::UpdateGroup {
                                group_id: group.id.clone(),
                                name: Some(local.edit_group_name.trim().to_string()),
                                description: Some(local.edit_group_desc.trim().to_string()),
                                avatar_media_key: None,
                            });
                        }
                        ui.separator();
                    }

                    ui.label(
                        RichText::new(format!("Membros ({})", state.group_members.len()))
                            .strong()
                            .color(palette.text_primary),
                    );
                    ui.add_space(4.0);
                    ScrollArea::vertical().max_height(220.0).show(ui, |ui| {
                        for m in &state.group_members {
                            widgets::row_rtl(ui, |ui| {
                                if group.my_role == GroupRole::Owner && m.role != GroupRole::Owner {
                                    if widgets::danger_button(ui, palette, "Expulsar").clicked() {
                                        controller.dispatch(AppCommand::KickMember {
                                            group_id: group.id.clone(),
                                            member_id: m.user.id.clone(),
                                        });
                                    }
                                    let label = if m.restricted {
                                        "Liberar"
                                    } else {
                                        "Restringir"
                                    };
                                    if widgets::secondary_button(ui, palette, label).clicked() {
                                        controller.dispatch(AppCommand::RestrictMember {
                                            group_id: group.id.clone(),
                                            member_id: m.user.id.clone(),
                                            restricted: !m.restricted,
                                        });
                                    }
                                }
                                ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                                    media_cache.show_avatar(
                                        ui,
                                        palette,
                                        m.user.avatar_url.as_deref(),
                                        &initials_of(&m.user.display_name),
                                        avatar_color(&m.user.id),
                                        24.0,
                                        &state.preferences.api_base_url,
                                        state.access_token.as_deref(),
                                    );
                                    ui.add(
                                        Label::new(
                                            RichText::new(&m.user.display_name)
                                                .color(palette.text_primary),
                                        )
                                        .truncate(),
                                    );
                                    if m.role == GroupRole::Owner {
                                        widgets::status_badge(
                                            ui,
                                            "Dono",
                                            palette.accent_text,
                                            palette.accent_soft,
                                        );
                                    }
                                });
                            });
                            ui.add_space(4.0);
                        }
                    });
                    ui.add_space(8.0);
                    if widgets::secondary_button(ui, palette, "Fechar").clicked() {
                        local.show_space_settings = false;
                    }
                });
        }
    }
}
