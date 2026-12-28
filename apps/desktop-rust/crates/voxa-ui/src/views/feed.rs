use egui::{
    Align, Color32, CornerRadius, Frame, Label, Layout, Margin, Pos2, Rect, RichText, ScrollArea,
    Sense, Stroke, TextEdit, Ui, Vec2,
};
use voxa_application::{ActiveSection, AppCommand, AppState, VoxaAppController};
use voxa_domain::{FeedScope, PostEmbedDto, PostEmbedProvider};

use crate::helpers::{avatar_color, format_time_hhmm, initials_of, resolve_media_url};
use crate::icons::{self, paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{VoxaPalette, RADIUS_MD, RADIUS_PILL, RADIUS_SM, RADIUS_XS};
use crate::widgets;

#[derive(Default)]
pub struct FeedViewState {
    pub scope: Option<FeedScope>,
    pub post_text: String,
    pub link_url: String,
    pub people_query: String,
}

pub fn render_feed_view(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut FeedViewState,
) {
    let current_scope = local.scope.unwrap_or(FeedScope::Explore);
    let my_user_id = state.current_user.as_ref().map(|u| u.id.as_str());

    ScrollArea::vertical()
        .id_salt("voxa_feed_scroll")
        .show(ui, |ui| {
            ui.with_layout(Layout::top_down(Align::Center), |ui| {
                let avail = ui.available_width();
                let show_sidebar = avail >= 760.0;
                let total_w = if show_sidebar {
                    avail.clamp(760.0, 900.0)
                } else {
                    avail.clamp(360.0, 620.0)
                };
                let sidebar_w = 264.0;
                let gap = 16.0;
                let main_w = if show_sidebar {
                    (total_w - sidebar_w - gap).max(460.0)
                } else {
                    total_w
                };

                ui.allocate_ui_with_layout(
                    Vec2::new(total_w, 0.0),
                    Layout::left_to_right(Align::Min),
                    |ui| {
                        // Coluna principal (~600px)
                        ui.allocate_ui_with_layout(
                            Vec2::new(main_w, 0.0),
                            Layout::top_down(Align::LEFT),
                            |ui| {
                                render_feed_main_column(
                                    ui,
                                    palette,
                                    state,
                                    controller,
                                    media_cache,
                                    local,
                                    current_scope,
                                    my_user_id,
                                );
                            },
                        );

                        if show_sidebar {
                            ui.add_space(gap);
                            // Sidebar direita (~264px): "Encontrar pessoas"
                            ui.allocate_ui_with_layout(
                                Vec2::new(sidebar_w, 0.0),
                                Layout::top_down(Align::LEFT),
                                |ui| {
                                    render_find_people_sidebar(
                                        ui,
                                        palette,
                                        state,
                                        controller,
                                        media_cache,
                                        local,
                                    );
                                },
                            );
                        }
                    },
                );
            });
            ui.add_space(76.0);
        });
}

#[allow(clippy::too_many_arguments)]
fn render_feed_main_column(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut FeedViewState,
    current_scope: FeedScope,
    my_user_id: Option<&str>,
) {
    // Header do Feed com abas em pílula
    widgets::row_rtl(ui, |ui| {
        if icons::icon_button(
            ui,
            palette,
            VoxaIcon::Refresh,
            30.0,
            "Atualizar feed",
            false,
        )
        .clicked()
        {
            controller.dispatch(AppCommand::LoadFeed {
                scope: current_scope,
            });
        }

        Frame::new()
            .fill(palette.bg_control)
            .corner_radius(CornerRadius::same(RADIUS_PILL))
            .inner_margin(Margin::same(3))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    for (scope, lbl) in [
                        (FeedScope::Explore, "Explorar"),
                        (FeedScope::Following, "Seguindo"),
                    ] {
                        let active = current_scope == scope;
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
                                    egui::Button::new(RichText::new(lbl).size(12.5).color(
                                        if active {
                                            palette.text_primary
                                        } else {
                                            palette.text_secondary
                                        },
                                    ))
                                    .corner_radius(CornerRadius::same(RADIUS_PILL))
                                    .min_size(Vec2::new(0.0, 26.0)),
                                )
                            })
                            .inner;
                        if resp.clicked() {
                            local.scope = Some(scope);
                            controller.dispatch(AppCommand::LoadFeed { scope });
                        }
                    }
                });
            });

        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
            ui.label(
                RichText::new("Feed")
                    .size(19.0)
                    .strong()
                    .color(palette.text_primary),
            );
        });
    });

    ui.add_space(10.0);

    // Compositor compacto
    widgets::card_frame(palette).show(ui, |ui| {
        ui.set_width(ui.available_width());
        ui.add_sized(
            Vec2::new(ui.available_width(), 54.0),
            TextEdit::multiline(&mut local.post_text)
                .desired_rows(2)
                .hint_text("O que você está fazendo agora?"),
        );
        ui.add_space(8.0);
        widgets::row_rtl(ui, |ui| {
            let can_post = !local.post_text.trim().is_empty() || !local.link_url.trim().is_empty();
            if widgets::primary_button(ui, palette, "Publicar").clicked() && can_post {
                let text = local.post_text.trim().to_string();
                let link = local.link_url.trim().to_string();
                controller.dispatch(AppCommand::CreateFeedPost {
                    content: if text.is_empty() { None } else { Some(text) },
                    media_key: None,
                    link_url: if link.is_empty() { None } else { Some(link) },
                });
                local.post_text.clear();
                local.link_url.clear();
            }
            ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                ui.add_sized(
                    Vec2::new(ui.available_width(), 30.0),
                    TextEdit::singleline(&mut local.link_url)
                        .hint_text("Link opcional (YouTube, site...)"),
                );
            });
        });
    });

    ui.add_space(12.0);

    if state.feed_posts.is_empty() {
        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.vertical_centered(|ui| {
                ui.add_space(14.0);
                ui.label(RichText::new("Nenhuma publicação ainda.").color(palette.text_muted));
                ui.add_space(14.0);
            });
        });
    }

    for post in &state.feed_posts {
        let is_mine = my_user_id == Some(post.author.id.as_str());
        widgets::card_frame(palette).show(ui, |ui| {
            ui.set_width(ui.available_width());
            // Cabeçalho do post: avatar, nome, @username, badge Você, hora
            ui.horizontal(|ui| {
                let av = media_cache.show_avatar(
                    ui,
                    palette,
                    post.author.avatar_url.as_deref(),
                    &initials_of(&post.author.display_name),
                    avatar_color(&post.author.id),
                    36.0,
                    &state.preferences.api_base_url,
                    state.access_token.as_deref(),
                );
                if state.is_user_online(&post.author.id) || post.author.online {
                    ui.painter().circle_filled(
                        Pos2::new(av.rect.right() - 4.0, av.rect.bottom() - 4.0),
                        4.5,
                        palette.success,
                    );
                }
                ui.vertical(|ui| {
                    ui.horizontal(|ui| {
                        ui.label(
                            RichText::new(&post.author.display_name)
                                .size(14.0)
                                .strong()
                                .color(palette.text_primary),
                        );
                        ui.label(
                            RichText::new(format!("@{}", post.author.username))
                                .size(12.0)
                                .color(palette.text_muted),
                        );
                        if is_mine {
                            widgets::status_badge(
                                ui,
                                "Você",
                                palette.accent_text,
                                palette.accent_soft,
                            );
                        }
                    });
                    let time_str = format_time_hhmm(&post.created_at);
                    if !time_str.is_empty() {
                        ui.label(RichText::new(time_str).size(11.5).color(palette.text_muted));
                    }
                });
            });

            // Embed (YouTube / Link) fiel ao Print 1 da Web
            if let Some(embed) = &post.embed {
                ui.add_space(10.0);
                render_post_embed(ui, palette, state, media_cache, embed);
            }

            // Imagem do post
            if let Some(img) = &post.image_url {
                let url = resolve_media_url(&state.preferences.api_base_url, img);
                ui.add_space(10.0);
                media_cache.show_media(
                    ui,
                    palette,
                    &url,
                    &state.preferences.api_base_url,
                    state.access_token.as_deref(),
                    Vec2::new(ui.available_width().min(560.0), 340.0),
                    CornerRadius::same(RADIUS_SM),
                    true,
                    None,
                );
            }

            // Pílulas de curtir e comentar (♡ X | 💬 Y)
            ui.add_space(10.0);
            ui.horizontal(|ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                Frame::new()
                    .fill(palette.bg_control)
                    .stroke(Stroke::new(1.0_f32, palette.border))
                    .corner_radius(CornerRadius::same(RADIUS_PILL))
                    .inner_margin(Margin::symmetric(10, 4))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 5.0;
                            let (heart_rect, _) =
                                ui.allocate_exact_size(Vec2::splat(14.0), Sense::hover());
                            let heart_color = if post.liked_by_me {
                                palette.danger
                            } else {
                                palette.text_secondary
                            };
                            paint_icon(ui.painter(), heart_rect, VoxaIcon::Heart, heart_color);
                            ui.label(
                                RichText::new(post.likes_count.to_string())
                                    .size(12.0)
                                    .color(palette.text_primary),
                            );
                        });
                    });

                Frame::new()
                    .fill(palette.bg_control)
                    .stroke(Stroke::new(1.0_f32, palette.border))
                    .corner_radius(CornerRadius::same(RADIUS_PILL))
                    .inner_margin(Margin::symmetric(10, 4))
                    .show(ui, |ui| {
                        ui.horizontal(|ui| {
                            ui.spacing_mut().item_spacing.x = 5.0;
                            let (msg_rect, _) =
                                ui.allocate_exact_size(Vec2::splat(14.0), Sense::hover());
                            paint_icon(
                                ui.painter(),
                                msg_rect,
                                VoxaIcon::MessageCircle,
                                palette.text_secondary,
                            );
                            ui.label(
                                RichText::new(post.comments_count.to_string())
                                    .size(12.0)
                                    .color(palette.text_primary),
                            );
                        });
                    });
            });

            // Legenda / texto do post (igual ao Print 1 da Web)
            if let Some(content) = &post.content {
                if !content.trim().is_empty() {
                    ui.add_space(8.0);
                    ui.horizontal_wrapped(|ui| {
                        ui.spacing_mut().item_spacing.x = 6.0;
                        ui.label(
                            RichText::new(&post.author.display_name)
                                .size(13.5)
                                .strong()
                                .color(palette.text_primary),
                        );
                        ui.label(
                            RichText::new(content)
                                .size(13.5)
                                .color(palette.text_primary),
                        );
                    });
                }
            }
        });
        ui.add_space(12.0);
    }
}

fn render_post_embed(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    media_cache: &RemoteImageCache,
    embed: &PostEmbedDto,
) {
    let is_youtube = embed.provider == PostEmbedProvider::Youtube;
    let thumb_url = embed
        .image_url
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .or_else(|| {
            if is_youtube {
                embed
                    .video_id
                    .as_deref()
                    .map(|id| format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"))
            } else {
                None
            }
        });

    let card_resp = Frame::new()
        .fill(palette.bg_surface_alt)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(RADIUS_MD))
        .inner_margin(Margin::same(0))
        .show(ui, |ui| {
            let w = ui.available_width();
            ui.set_width(w);

            // Área de thumbnail 16:9 (escura para YouTube) com botão play centralizado
            if let Some(url) = &thumb_url {
                let thumb_h = (w * 9.0 / 16.0).clamp(180.0, 310.0);
                let (media_rect, _) = ui.allocate_exact_size(Vec2::new(w, thumb_h), Sense::click());
                if ui.is_rect_visible(media_rect) {
                    let top_radius = CornerRadius {
                        nw: RADIUS_MD,
                        ne: RADIUS_MD,
                        sw: 0,
                        se: 0,
                    };
                    ui.painter()
                        .rect_filled(media_rect, top_radius, palette.media_surface);

                    let resolved = resolve_media_url(&state.preferences.api_base_url, url);
                    if let Some(tex) = media_cache.texture_for(
                        ui.ctx(),
                        &resolved,
                        &state.preferences.api_base_url,
                        state.access_token.as_deref(),
                    ) {
                        let natural = tex.resolution_vec2();
                        let scale = (media_rect.width() / natural.x.max(1.0))
                            .min(media_rect.height() / natural.y.max(1.0));
                        let draw_size = natural * scale;
                        let img_rect = Rect::from_center_size(media_rect.center(), draw_size);
                        ui.painter().image(
                            tex.id(),
                            img_rect,
                            Rect::from_min_max(Pos2::ZERO, Pos2::new(1.0, 1.0)),
                            Color32::WHITE,
                        );
                    }

                    if is_youtube {
                        let center = media_rect.center();
                        ui.painter()
                            .circle_filled(center, 24.0, Color32::from_black_alpha(175));
                        ui.painter().circle_stroke(
                            center,
                            24.0,
                            Stroke::new(1.5_f32, Color32::from_white_alpha(180)),
                        );
                        let play_rect = Rect::from_center_size(
                            Pos2::new(center.x + 1.5, center.y),
                            Vec2::splat(20.0),
                        );
                        paint_icon(ui.painter(), play_rect, VoxaIcon::Play, Color32::WHITE);
                    }
                }
            }

            // Faixa inferior do embed (badge YouTube + título + site + ícone link externo)
            Frame::new()
                .fill(palette.bg_surface_alt)
                .inner_margin(Margin::symmetric(12, 9))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    widgets::row_rtl(ui, |ui| {
                        let (ext_rect, _) =
                            ui.allocate_exact_size(Vec2::splat(15.0), Sense::hover());
                        paint_icon(
                            ui.painter(),
                            ext_rect,
                            VoxaIcon::ExternalLink,
                            palette.text_muted,
                        );

                        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                            ui.spacing_mut().item_spacing.x = 8.0;
                            let (prov_lbl, prov_fg, prov_bg) = match embed.provider {
                                PostEmbedProvider::Youtube => {
                                    ("YouTube", palette.danger, palette.danger_bg)
                                }
                                PostEmbedProvider::Spotify => {
                                    ("Spotify", palette.success, palette.success_bg)
                                }
                                PostEmbedProvider::Reddit => {
                                    ("Reddit", palette.warning, palette.warning_bg)
                                }
                                PostEmbedProvider::Link => {
                                    ("Link", palette.accent_text, palette.accent_soft)
                                }
                            };
                            widgets::status_badge(ui, prov_lbl, prov_fg, prov_bg);

                            if let Some(title) = &embed.title {
                                ui.add(
                                    Label::new(
                                        RichText::new(title)
                                            .size(13.0)
                                            .strong()
                                            .color(palette.text_primary),
                                    )
                                    .truncate(),
                                );
                            }
                            let site = embed.site_name.as_deref().unwrap_or(prov_lbl);
                            ui.add(
                                Label::new(
                                    RichText::new(site).size(12.0).color(palette.text_muted),
                                )
                                .truncate(),
                            );
                        });
                    });
                });
        })
        .response
        .interact(Sense::click())
        .on_hover_text(format!("Abrir {}", embed.url));

    if card_resp.clicked() {
        let _ = open::that(&embed.url);
    }
}

fn render_find_people_sidebar(
    ui: &mut Ui,
    palette: &VoxaPalette,
    state: &AppState,
    controller: &VoxaAppController,
    media_cache: &RemoteImageCache,
    local: &mut FeedViewState,
) {
    widgets::card_frame(palette).show(ui, |ui| {
        ui.set_width(ui.available_width());
        ui.label(
            RichText::new("Encontrar pessoas")
                .size(14.5)
                .strong()
                .color(palette.text_primary),
        );

        let following = state
            .current_user
            .as_ref()
            .and_then(|u| u.following_count)
            .unwrap_or(state.connections.connected.len() as u32);
        let followers = state
            .current_user
            .as_ref()
            .and_then(|u| u.followers_count)
            .unwrap_or(0);
        ui.label(
            RichText::new(format!("Seguindo {following} • Seguidores {followers}"))
                .size(11.5)
                .color(palette.text_muted),
        );

        ui.add_space(10.0);

        // Campo de busca em pílula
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
                    let resp = ui.add_sized(
                        Vec2::new(ui.available_width(), 22.0),
                        TextEdit::singleline(&mut local.people_query)
                            .frame(Frame::NONE)
                            .hint_text("Buscar pessoas por @ ou nome..."),
                    );
                    if resp.lost_focus()
                        && ui.input(|i| i.key_pressed(egui::Key::Enter))
                        && !local.people_query.trim().is_empty()
                    {
                        controller.dispatch(AppCommand::SearchUsers {
                            query: local.people_query.trim().to_string(),
                        });
                    }
                });
            });

        ui.add_space(10.0);

        // Resultados da busca (se houver) ou conexões existentes
        if !local.people_query.trim().is_empty() && !state.user_search_results.is_empty() {
            for u in state.user_search_results.iter().take(6) {
                widgets::row_rtl(ui, |ui| {
                    if ui
                        .add(
                            egui::Button::new(
                                RichText::new("Conectar")
                                    .size(11.5)
                                    .color(palette.accent_text),
                            )
                            .fill(palette.accent_soft)
                            .corner_radius(CornerRadius::same(RADIUS_XS)),
                        )
                        .clicked()
                    {
                        controller.dispatch(AppCommand::SendConnectionRequest {
                            target_user_id: u.id.clone(),
                        });
                    }
                    ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                        media_cache.show_avatar(
                            ui,
                            palette,
                            u.avatar_url.as_deref(),
                            &initials_of(&u.display_name),
                            avatar_color(&u.id),
                            30.0,
                            &state.preferences.api_base_url,
                            state.access_token.as_deref(),
                        );
                        ui.vertical(|ui| {
                            ui.spacing_mut().item_spacing.y = 0.0;
                            ui.add(
                                Label::new(
                                    RichText::new(&u.display_name)
                                        .size(12.5)
                                        .strong()
                                        .color(palette.text_primary),
                                )
                                .truncate(),
                            );
                            ui.add(
                                Label::new(
                                    RichText::new(format!("@{}", u.username))
                                        .size(11.0)
                                        .color(palette.text_muted),
                                )
                                .truncate(),
                            );
                        });
                    });
                });
                ui.add_space(6.0);
            }
        } else if !state.connections.connected.is_empty() {
            for c in state.connections.connected.iter().take(6) {
                widgets::row_rtl(ui, |ui| {
                    if ui
                        .add(
                            egui::Button::new(
                                RichText::new("DM").size(11.5).color(palette.text_primary),
                            )
                            .fill(palette.bg_control)
                            .stroke(Stroke::new(1.0_f32, palette.border))
                            .corner_radius(CornerRadius::same(RADIUS_XS)),
                        )
                        .clicked()
                    {
                        controller
                            .dispatch(AppCommand::SelectSection(ActiveSection::DirectMessages));
                        controller.dispatch(AppCommand::SelectDmUser(c.peer.id.clone()));
                    }
                    ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                        media_cache.show_avatar(
                            ui,
                            palette,
                            c.peer.avatar_url.as_deref(),
                            &initials_of(&c.peer.display_name),
                            avatar_color(&c.peer.id),
                            30.0,
                            &state.preferences.api_base_url,
                            state.access_token.as_deref(),
                        );
                        ui.vertical(|ui| {
                            ui.spacing_mut().item_spacing.y = 0.0;
                            ui.add(
                                Label::new(
                                    RichText::new(&c.peer.display_name)
                                        .size(12.5)
                                        .strong()
                                        .color(palette.text_primary),
                                )
                                .truncate(),
                            );
                            ui.add(
                                Label::new(
                                    RichText::new(format!("@{}", c.peer.username))
                                        .size(11.0)
                                        .color(palette.text_muted),
                                )
                                .truncate(),
                            );
                        });
                    });
                });
                ui.add_space(6.0);
            }
        } else {
            ui.label(
                RichText::new("Digite um nome ou @username e aperte Enter para buscar.")
                    .size(11.5)
                    .color(palette.text_muted),
            );
        }
    });
}
