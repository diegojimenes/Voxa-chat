use chrono::{DateTime, Local};
use egui::Color32;

/// Extrai até 2 iniciais maiúsculas para exibir em avatares circulares ou quadrados.
pub fn initials_of(name: &str) -> String {
    let parts: Vec<&str> = name.split_whitespace().filter(|p| !p.is_empty()).collect();
    match parts.as_slice() {
        [] => "VX".to_string(),
        [single] => single.chars().take(2).collect::<String>().to_uppercase(),
        [first, second, ..] => {
            let mut out = String::new();
            if let Some(c) = first.chars().next() {
                out.push(c);
            }
            if let Some(c) = second.chars().next() {
                out.push(c);
            }
            out.to_uppercase()
        }
    }
}

/// Cor determinística agradável para avatar baseada em ID ou nome (sem tons roxos/blurple).
pub fn avatar_color(seed: &str) -> Color32 {
    const PALETTE: [Color32; 8] = [
        Color32::from_rgb(0x00, 0x66, 0xD6),
        Color32::from_rgb(0x0F, 0x76, 0x6E),
        Color32::from_rgb(0x15, 0x80, 0x3D),
        Color32::from_rgb(0x02, 0x84, 0xC7),
        Color32::from_rgb(0xC2, 0x41, 0x0C),
        Color32::from_rgb(0xBE, 0x18, 0x5D),
        Color32::from_rgb(0x1D, 0x4E, 0xD8),
        Color32::from_rgb(0x0E, 0x74, 0x90),
    ];
    let hash = seed
        .bytes()
        .fold(0usize, |acc, b| acc.wrapping_mul(31).wrapping_add(b as usize));
    PALETTE[hash % PALETTE.len()]
}

/// Resolve URL relativa de mídia (`/media/...` ou `/api/...`) contra a origem da API.
pub fn resolve_media_url(api_base_url: &str, raw_url: &str) -> String {
    let trimmed = raw_url.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return trimmed.to_string();
    }
    let origin = api_base_url
        .trim()
        .trim_end_matches('/')
        .trim_end_matches("/api/v1")
        .trim_end_matches('/');
    if trimmed.starts_with('/') {
        format!("{origin}{trimmed}")
    } else {
        format!("{origin}/{trimmed}")
    }
}

/// Formata duração em segundos como `mm:ss`.
pub fn format_duration(seconds: u32) -> String {
    let mins = seconds / 60;
    let secs = seconds % 60;
    format!("{mins}:{secs:02}")
}

/// Formata timestamp ISO 8601 no horário local como `HH:MM`.
pub fn format_time_hhmm(iso: &str) -> String {
    if let Ok(dt) = DateTime::parse_from_rfc3339(iso) {
        let local = dt.with_timezone(&Local);
        return local.format("%H:%M").to_string();
    }
    String::new()
}

/// Verifica se dois timestamps ISO 8601 estão dentro de `max_minutes` de diferença.
pub fn is_within_group_window(prev_iso: &str, curr_iso: &str, max_minutes: i64) -> bool {
    let (Ok(prev), Ok(curr)) = (
        DateTime::parse_from_rfc3339(prev_iso),
        DateTime::parse_from_rfc3339(curr_iso),
    ) else {
        return false;
    };
    let delta = curr.signed_duration_since(prev);
    delta.num_seconds() >= 0 && delta.num_seconds() <= max_minutes * 60
}

/// Infere MIME type básico para upload de imagens locais.
pub fn guess_image_mime(file_name: &str) -> &'static str {
    let lower = file_name.to_ascii_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else {
        "image/jpeg"
    }
}