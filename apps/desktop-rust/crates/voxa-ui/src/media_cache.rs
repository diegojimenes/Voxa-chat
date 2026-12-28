use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use egui::{
    Align2, Color32, ColorImage, Context, CornerRadius, FontId, Image, Rect, Response, Sense,
    Stroke, TextureHandle, TextureOptions, Ui, Vec2,
};
use reqwest::redirect::Policy;
use url::Url;

use crate::theme::VoxaPalette;

const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024; // 10 MiB
const MAX_CACHE_ENTRIES: usize = 200;

enum CacheEntry {
    Loading,
    Decoded(ColorImage),
    Loaded(TextureHandle),
    Failed,
}

#[derive(Clone)]
pub struct RemoteImageCache {
    runtime: tokio::runtime::Handle,
    client: reqwest::Client,
    entries: Arc<Mutex<HashMap<String, CacheEntry>>>,
}

impl RemoteImageCache {
    pub fn new(runtime: tokio::runtime::Handle) -> Self {
        let policy = Policy::custom(|attempt| {
            if attempt.previous().len() >= 3 {
                return attempt.stop();
            }
            if is_allowed_media_url(attempt.url()) {
                attempt.follow()
            } else {
                attempt.stop()
            }
        });

        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .redirect(policy)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            runtime,
            client,
            entries: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Retorna textura pronta, solicita download assíncrono se ainda não estiver em cache,
    /// ou retorna `None` enquanto carrega / se falhou.
    pub fn texture_for(
        &self,
        ctx: &Context,
        url: &str,
        api_base_url: &str,
        access_token: Option<&str>,
    ) -> Option<TextureHandle> {
        let trimmed = url.trim();
        if trimmed.is_empty() {
            return None;
        }

        let mut guard = self.entries.lock().ok()?;
        if let Some(entry) = guard.get_mut(trimmed) {
            match entry {
                CacheEntry::Loaded(handle) => return Some(handle.clone()),
                CacheEntry::Decoded(img) => {
                    let color_img = std::mem::take(img);
                    let handle = ctx.load_texture(trimmed, color_img, TextureOptions::LINEAR);
                    *entry = CacheEntry::Loaded(handle.clone());
                    return Some(handle);
                }
                CacheEntry::Loading | CacheEntry::Failed => return None,
            }
        }

        let Ok(parsed) = Url::parse(trimmed) else {
            guard.insert(trimmed.to_string(), CacheEntry::Failed);
            return None;
        };
        if !is_allowed_media_url(&parsed) {
            guard.insert(trimmed.to_string(), CacheEntry::Failed);
            return None;
        }

        if guard.len() >= MAX_CACHE_ENTRIES {
            guard.clear();
        }
        guard.insert(trimmed.to_string(), CacheEntry::Loading);
        drop(guard);

        let attach_auth = is_same_origin(api_base_url, &parsed);
        let token_owned = if attach_auth {
            access_token.map(str::to_string)
        } else {
            None
        };

        let client = self.client.clone();
        let entries = Arc::clone(&self.entries);
        let key = trimmed.to_string();
        let egui_ctx = ctx.clone();

        self.runtime.spawn(async move {
            let outcome = fetch_and_decode(client, parsed, token_owned).await;
            if let Ok(mut map) = entries.lock() {
                match outcome {
                    Some(color_image) => {
                        map.insert(key, CacheEntry::Decoded(color_image));
                    }
                    None => {
                        map.insert(key, CacheEntry::Failed);
                    }
                }
            }
            egui_ctx.request_repaint();
        });

        None
    }

    /// Renderiza uma imagem/GIF/figurinha remota com placeholder arredondado enquanto carrega.
    #[allow(clippy::too_many_arguments)]
    pub fn show_media(
        &self,
        ui: &mut Ui,
        palette: &VoxaPalette,
        url: &str,
        api_base_url: &str,
        access_token: Option<&str>,
        max_size: Vec2,
        corner_radius: CornerRadius,
        with_border: bool,
        badge: Option<&str>,
    ) -> Response {
        if let Some(tex) = self.texture_for(ui.ctx(), url, api_base_url, access_token) {
            let tex_size = tex.resolution_vec2();
            let display_size = fit_within(tex_size, max_size);
            let resp = ui.add(
                Image::from_texture(&tex)
                    .fit_to_exact_size(display_size)
                    .corner_radius(corner_radius),
            );
            if with_border && ui.is_rect_visible(resp.rect) {
                ui.painter().rect_stroke(
                    resp.rect,
                    corner_radius,
                    Stroke::new(1.0_f32, palette.border),
                    egui::StrokeKind::Inside,
                );
            }
            if let Some(badge_text) = badge {
                paint_media_badge(ui, resp.rect, badge_text);
            }
            resp
        } else {
            let placeholder_size =
                Vec2::new(max_size.x.clamp(80.0, 220.0), max_size.y.clamp(64.0, 140.0));
            let (rect, resp) = ui.allocate_exact_size(placeholder_size, Sense::hover());
            if ui.is_rect_visible(rect) {
                ui.painter()
                    .rect_filled(rect, corner_radius, palette.bg_surface_alt);
                if with_border {
                    ui.painter().rect_stroke(
                        rect,
                        corner_radius,
                        Stroke::new(1.0_f32, palette.border),
                        egui::StrokeKind::Inside,
                    );
                }
                let label = badge.unwrap_or("Carregando mídia...");
                ui.painter().text(
                    rect.center(),
                    Align2::CENTER_CENTER,
                    label,
                    FontId::proportional(11.5),
                    palette.text_muted,
                );
            }
            resp
        }
    }

    /// Renderiza avatar circular a partir de URL remota, com fallback imediato para iniciais.
    #[allow(clippy::too_many_arguments)]
    pub fn show_avatar(
        &self,
        ui: &mut Ui,
        palette: &VoxaPalette,
        avatar_url: Option<&str>,
        initials: &str,
        bg_color: Color32,
        size: f32,
        api_base_url: &str,
        access_token: Option<&str>,
    ) -> Response {
        if let Some(raw_url) = avatar_url.filter(|s| !s.trim().is_empty()) {
            let resolved = crate::helpers::resolve_media_url(api_base_url, raw_url);
            if let Some(tex) = self.texture_for(ui.ctx(), &resolved, api_base_url, access_token) {
                let radius = CornerRadius::same((size * 0.5).clamp(4.0, 255.0) as u8);
                let resp = ui.add(
                    Image::from_texture(&tex)
                        .fit_to_exact_size(Vec2::splat(size))
                        .corner_radius(radius),
                );
                if ui.is_rect_visible(resp.rect) {
                    ui.painter().circle_stroke(
                        resp.rect.center(),
                        size * 0.5 - 0.5,
                        Stroke::new(1.0_f32, palette.border),
                    );
                }
                return resp;
            }
        }
        crate::widgets::avatar_circle(ui, initials, bg_color, size)
    }
}

fn paint_media_badge(ui: &Ui, rect: Rect, text: &str) {
    if !ui.is_rect_visible(rect) {
        return;
    }
    let badge_rect = Rect::from_min_size(
        egui::pos2(rect.right() - 38.0, rect.top() + 8.0),
        Vec2::new(30.0, 18.0),
    );
    ui.painter().rect_filled(
        badge_rect,
        CornerRadius::same(6),
        Color32::from_black_alpha(175),
    );
    ui.painter().text(
        badge_rect.center(),
        Align2::CENTER_CENTER,
        text,
        FontId::proportional(10.0),
        Color32::WHITE,
    );
}

fn fit_within(natural: Vec2, max_size: Vec2) -> Vec2 {
    if natural.x <= 0.0 || natural.y <= 0.0 {
        return max_size;
    }
    let scale_x = max_size.x / natural.x;
    let scale_y = max_size.y / natural.y;
    let scale = scale_x.min(scale_y).min(1.0);
    Vec2::new((natural.x * scale).max(24.0), (natural.y * scale).max(24.0))
}

async fn fetch_and_decode(
    client: reqwest::Client,
    url: Url,
    bearer_token: Option<String>,
) -> Option<ColorImage> {
    let mut req = client.get(url);
    if let Some(token) = bearer_token {
        req = req.bearer_auth(token);
    }

    let mut resp = req.send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    if let Some(len) = resp.content_length() {
        if len > MAX_IMAGE_BYTES as u64 {
            return None;
        }
    }

    let mut buf = Vec::new();
    while let Some(chunk) = resp.chunk().await.ok()? {
        if buf.len().saturating_add(chunk.len()) > MAX_IMAGE_BYTES {
            return None;
        }
        buf.extend_from_slice(&chunk);
    }

    if buf.is_empty() {
        return None;
    }

    tokio::task::spawn_blocking(move || {
        let dynamic = image::load_from_memory(&buf).ok()?;
        let rgba = dynamic.to_rgba8();
        let (w, h) = rgba.dimensions();
        Some(ColorImage::from_rgba_unmultiplied(
            [w as usize, h as usize],
            rgba.as_raw(),
        ))
    })
    .await
    .ok()
    .flatten()
}

/// Permite apenas `https://` ou loopback de desenvolvimento (`localhost`, `127.0.0.1`, `[::1]`).
pub fn is_allowed_media_url(url: &Url) -> bool {
    match url.scheme() {
        "https" => true,
        "http" => matches!(
            url.host_str(),
            Some("localhost" | "127.0.0.1" | "::1" | "[::1]")
        ),
        _ => false,
    }
}

/// Retorna `true` somente quando a URL alvo compartilha exatamente a mesma origem da `api_base_url`.
pub fn is_same_origin(api_base_url: &str, target: &Url) -> bool {
    let Ok(api) = Url::parse(api_base_url.trim()) else {
        return false;
    };
    api.scheme() == target.scheme()
        && api.host_str() == target.host_str()
        && api.port_or_known_default() == target.port_or_known_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_origin_matches_api_only() {
        let api = "https://api.voxa.app/api/v1";
        let own_media = Url::parse("https://api.voxa.app/media/avatar.png").unwrap();
        let external = Url::parse("https://media.giphy.com/media/abc/giphy.gif").unwrap();
        let diff_port = Url::parse("https://api.voxa.app:8443/media/avatar.png").unwrap();

        assert!(is_same_origin(api, &own_media));
        assert!(!is_same_origin(api, &external));
        assert!(!is_same_origin(api, &diff_port));
    }

    #[test]
    fn allowed_media_url_blocks_plain_http_except_loopback() {
        assert!(is_allowed_media_url(
            &Url::parse("https://cdn.example.com/a.png").unwrap()
        ));
        assert!(is_allowed_media_url(
            &Url::parse("http://localhost:3000/media/a.png").unwrap()
        ));
        assert!(is_allowed_media_url(
            &Url::parse("http://127.0.0.1:4000/a.png").unwrap()
        ));
        assert!(!is_allowed_media_url(
            &Url::parse("http://example.com/a.png").unwrap()
        ));
        assert!(!is_allowed_media_url(
            &Url::parse("file:///etc/passwd").unwrap()
        ));
    }
}
