use egui::{Image, RichText, ScrollArea, TextEdit, Ui, Vec2};
use voxa_application::{AppCommand, AppState, VoxaAppController};
use voxa_domain::FeedScope;

use crate::helpers::{avatar_color, initials_of, resolve_media_url};
use crate::theme::VoxaPalette;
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
    local: &mut FeedViewState,
) {
    let current_scope = local.scope.unwrap_or(FeedScope::Explore);
    ui.horizontal(|ui| {
        ui.label(RichText::new("Feed Voxa").size(18.0).strong());
        if ui.selectable_label(current_scope == FeedScope::Explore, "Explorar").clicked() {
            local.scope = Some(FeedScope::Explore);
            controller.dispatch(AppCommand::LoadFeed { scope: FeedScope::Explore });
        }
        if ui.selectable_label(current_scope == FeedScope::Following, "Seguindo").clicked() {
            local.scope = Some(FeedScope::Following);
            controller.dispatch(AppCommand::LoadFeed { scope: FeedScope::Following });
        }
        if widgets::secondary_button(ui, palette, "Atualizar").clicked() {
            controller.dispatch(AppCommand::LoadFeed { scope: current_scope });
        }
    });
    ui.separator();

    widgets::card_frame(palette).show(ui, |ui| {
        ui.set_width(ui.available_width());
        ui.add(TextEdit::multiline(&mut local.post_text).desired_rows(2).hint_text("O que você está fazendo agora?"));
        ui.horizontal(|ui| {
            ui.add(TextEdit::singleline(&mut local.link_url).hint_text("Link opcional (YouTube, site...)"));
            if widgets::primary_button(ui, palette, "Publicar").clicked() && !local.post_text.trim().is_empty() {
                let link = local.link_url.trim().to_string();
                controller.dispatch(AppCommand::CreateFeedPost {
                    content: Some(local.post_text.trim().to_string()),
                    media_key: None,
                    link_url: if link.is_empty() { None } else { Some(link) },
                });
                local.post_text.clear();
                local.link_url.clear();
            }
        });
    });

    ui.add_space(10.0);
    ScrollArea::vertical().show(ui, |ui| {
        for post in &state.feed_posts {
            widgets::card_frame(palette).show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal(|ui| {
                    widgets::avatar_circle(ui, &initials_of(&post.author.display_name), avatar_color(&post.author.id), 28.0);
                    ui.label(RichText::new(&post.author.display_name).strong());
                    ui.label(RichText::new(format!("@{}", post.author.username)).small().color(palette.text_muted));
                });
                if let Some(content) = &post.content {
                    ui.add_space(4.0);
                    ui.label(content);
                }
                if let Some(img) = &post.image_url {
                    let url = resolve_media_url(&state.preferences.api_base_url, img);
                    ui.add_space(4.0);
                    ui.add(Image::from_uri(url).max_size(Vec2::new(420.0, 280.0)).corner_radius(8.0));
                }
                ui.add_space(4.0);
                ui.label(
                    RichText::new(format!("❤ {}  •  💬 {}", post.likes_count, post.comments_count))
                        .small()
                        .color(palette.text_muted),
                );
            });
            ui.add_space(8.0);
        }
    });
}

