use egui::{
    Align, Color32, CornerRadius, Frame, Label, Layout, Margin, RichText, ScrollArea, Sense,
    Stroke, TextEdit, Ui, Vec2,
};
use voxa_application::{AppCommand, AppState, VoxaAppController};
use voxa_domain::FeedScope;

use crate::helpers::{avatar_color, format_time_hhmm, initials_of, resolve_media_url};
use crate::icons::{self, paint_icon, VoxaIcon};
use crate::media_cache::RemoteImageCache;
use crate::theme::{VoxaPalette, RADIUS_PILL, RADIUS_SM};
use crate::widgets;

#[derive(Default)]
pub struct FeedViewState {
    pub scope: Option<FeedScope>,
    pub post_text: String,
    pub link_url: String,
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

    ScrollArea::vertical()
        .id_salt("voxa_feed_scroll")
        .show(ui, |ui| {
            ui.with_layout(Layout::top_down(Align::Center), |ui| {
                let col_w = ui.available_width().clamp(360.0, 620.0);
                ui.allocate_ui_with_layout(
                    Vec2::new(col_w, 0.0),
                    Layout::top_down(Align::LEFT),
                    |ui| {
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
                                                        egui::Button::new(
                                                            RichText::new(lbl).size(12.5).color(
                                                                if active {
                                                                    palette.text_primary
                                                                } else {
                                                                    palette.text_secondary
                                                                },
                                                            ),
                                                        )
                                                        .corner_radius(CornerRadius::same(
                                                            RADIUS_PILL,
                                                        ))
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

                        ui.add_space(12.0);

                        // Compositor de post
                        widgets::card_frame(palette).show(ui, |ui| {
                            ui.set_width(ui.available_width());
                            ui.add_sized(
                                Vec2::new(ui.available_width(), 64.0),
                                TextEdit::multiline(&mut local.post_text)
                                    .desired_rows(2)
                                    .hint_text("O que você está fazendo agora?"),
                            );
                            ui.add_space(8.0);
                            widgets::row_rtl(ui, |ui| {
                                let can_post = !local.post_text.trim().is_empty();
                                if widgets::primary_button(ui, palette, "Publicar").clicked()
                                    && can_post
                                {
                                    let link = local.link_url.trim().to_string();
                                    controller.dispatch(AppCommand::CreateFeedPost {
                                        content: Some(local.post_text.trim().to_string()),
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
                                    ui.add_space(12.0);
                                    ui.label(
                                        RichText::new("Nenhuma publicação ainda.")
                                            .color(palette.text_muted),
                                    );
                                    ui.add_space(12.0);
                                });
                            });
                        }

                        for post in &state.feed_posts {
                            widgets::card_frame(palette).show(ui, |ui| {
                                ui.set_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    media_cache.show_avatar(
                                        ui,
                                        palette,
                                        post.author.avatar_url.as_deref(),
                                        &initials_of(&post.author.display_name),
                                        avatar_color(&post.author.id),
                                        36.0,
                                        &state.preferences.api_base_url,
                                        state.access_token.as_deref(),
                                    );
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
                                            let time_str = format_time_hhmm(&post.created_at);
                                            if !time_str.is_empty() {
                                                ui.label(
                                                    RichText::new(format!("• {time_str}"))
                                                        .size(11.5)
                                                        .color(palette.text_muted),
                                                );
                                            }
                                        });
                                    });
                                });

                                if let Some(content) = &post.content {
                                    if !content.trim().is_empty() {
                                        ui.add_space(8.0);
                                        ui.add(
                                            Label::new(
                                                RichText::new(content)
                                                    .size(14.0)
                                                    .color(palette.text_primary),
                                            )
                                            .wrap(),
                                        );
                                    }
                                }

                                if let Some(img) = &post.image_url {
                                    let url =
                                        resolve_media_url(&state.preferences.api_base_url, img);
                                    ui.add_space(8.0);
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

                                ui.add_space(10.0);
                                ui.horizontal(|ui| {
                                    let (heart_rect, _) =
                                        ui.allocate_exact_size(Vec2::splat(15.0), Sense::hover());
                                    let heart_color = if post.liked_by_me {
                                        palette.danger
                                    } else {
                                        palette.text_muted
                                    };
                                    paint_icon(
                                        ui.painter(),
                                        heart_rect,
                                        VoxaIcon::Heart,
                                        heart_color,
                                    );
                                    ui.label(
                                        RichText::new(post.likes_count.to_string())
                                            .size(12.5)
                                            .color(palette.text_secondary),
                                    );

                                    ui.add_space(12.0);
                                    let (msg_rect, _) =
                                        ui.allocate_exact_size(Vec2::splat(15.0), Sense::hover());
                                    paint_icon(
                                        ui.painter(),
                                        msg_rect,
                                        VoxaIcon::MessageCircle,
                                        palette.text_muted,
                                    );
                                    ui.label(
                                        RichText::new(post.comments_count.to_string())
                                            .size(12.5)
                                            .color(palette.text_secondary),
                                    );
                                });
                            });
                            ui.add_space(10.0);
                        }
                    },
                );
            });
        });
}
