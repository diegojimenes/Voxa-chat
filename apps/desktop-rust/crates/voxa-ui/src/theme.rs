use std::path::Path;
use std::sync::Arc;

use egui::{
    Color32, Context, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Margin, Shadow,
    Stroke, Style, TextStyle, Vec2, Visuals,
};

pub const RADIUS_XS: u8 = 8;
pub const RADIUS_SM: u8 = 12;
pub const RADIUS_MD: u8 = 16;
pub const RADIUS_LG: u8 = 20;
pub const RADIUS_PILL: u8 = 255;

/// Paleta oficial Apple Liquid Glass do Voxa Desktop (Light Glass e Dark Glass).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VoxaPalette {
    pub dark_mode: bool,
    pub bg_canvas: Color32,
    pub bg_rail: Color32,
    pub bg_sidebar: Color32,
    pub bg_surface: Color32,
    pub bg_surface_alt: Color32,
    pub bg_control: Color32,
    pub bg_control_hover: Color32,
    pub bg_control_active: Color32,
    pub bg_input: Color32,
    pub border: Color32,
    pub border_strong: Color32,
    pub text_primary: Color32,
    pub text_secondary: Color32,
    pub text_muted: Color32,
    pub accent: Color32,
    pub accent_solid: Color32,
    pub accent_hover: Color32,
    pub accent_soft: Color32,
    pub accent_text: Color32,
    pub success: Color32,
    pub success_bg: Color32,
    pub danger: Color32,
    pub danger_bg: Color32,
    pub warning: Color32,
    pub warning_bg: Color32,
    pub media_surface: Color32,
}

impl VoxaPalette {
    /// Paleta Light Glass calibrada a partir de `apps/web/src/shared/styles/theme.css`.
    pub fn light() -> Self {
        Self {
            dark_mode: false,
            bg_canvas: Color32::from_rgb(0xF2, 0xF5, 0xFA),
            bg_rail: Color32::from_rgb(0xED, 0xF2, 0xF9),
            bg_sidebar: Color32::from_rgb(0xF5, 0xF8, 0xFD),
            bg_surface: Color32::from_rgb(0xFF, 0xFF, 0xFF),
            bg_surface_alt: Color32::from_rgb(0xF4, 0xF7, 0xFC),
            bg_control: Color32::from_rgba_unmultiplied(15, 23, 42, 14),
            bg_control_hover: Color32::from_rgba_unmultiplied(15, 23, 42, 24),
            bg_control_active: Color32::from_rgba_unmultiplied(15, 23, 42, 33),
            bg_input: Color32::from_rgb(0xFF, 0xFF, 0xFF),
            border: Color32::from_rgba_unmultiplied(15, 23, 42, 23),
            border_strong: Color32::from_rgba_unmultiplied(15, 23, 42, 38),
            text_primary: Color32::from_rgb(0x0F, 0x17, 0x2A),
            text_secondary: Color32::from_rgb(0x33, 0x41, 0x55),
            text_muted: Color32::from_rgb(0x4E, 0x5E, 0x75),
            accent: Color32::from_rgb(0x00, 0x7A, 0xFF),
            accent_solid: Color32::from_rgb(0x00, 0x5C, 0xC4),
            accent_hover: Color32::from_rgb(0x00, 0x4C, 0xA3),
            accent_soft: Color32::from_rgb(0xEB, 0xF3, 0xFE),
            accent_text: Color32::from_rgb(0x00, 0x62, 0xCC),
            success: Color32::from_rgb(0x24, 0x8A, 0x3D),
            success_bg: Color32::from_rgba_unmultiplied(36, 138, 61, 31),
            danger: Color32::from_rgb(0xD7, 0x00, 0x15),
            danger_bg: Color32::from_rgba_unmultiplied(215, 0, 21, 26),
            warning: Color32::from_rgb(0xB2, 0x6A, 0x00),
            warning_bg: Color32::from_rgba_unmultiplied(178, 106, 0, 31),
            media_surface: Color32::from_rgb(0x05, 0x08, 0x0F),
        }
    }

    /// Paleta Dark Glass calibrada a partir de `apps/web/src/shared/styles/theme.css`.
    pub fn dark() -> Self {
        Self {
            dark_mode: true,
            bg_canvas: Color32::from_rgb(0x07, 0x0B, 0x14),
            bg_rail: Color32::from_rgb(0x0B, 0x11, 0x1E),
            bg_sidebar: Color32::from_rgb(0x13, 0x1B, 0x2B),
            bg_surface: Color32::from_rgb(0x10, 0x17, 0x24),
            bg_surface_alt: Color32::from_rgb(0x17, 0x20, 0x33),
            bg_control: Color32::from_rgba_unmultiplied(255, 255, 255, 20),
            bg_control_hover: Color32::from_rgba_unmultiplied(255, 255, 255, 36),
            bg_control_active: Color32::from_rgba_unmultiplied(255, 255, 255, 46),
            bg_input: Color32::from_rgb(0x0B, 0x11, 0x1E),
            border: Color32::from_rgba_unmultiplied(255, 255, 255, 28),
            border_strong: Color32::from_rgba_unmultiplied(255, 255, 255, 46),
            text_primary: Color32::from_rgb(0xF5, 0xF7, 0xFA),
            text_secondary: Color32::from_rgb(0xB8, 0xC4, 0xD8),
            text_muted: Color32::from_rgb(0x93, 0xA2, 0xBA),
            accent: Color32::from_rgb(0x0A, 0x84, 0xFF),
            accent_solid: Color32::from_rgb(0x00, 0x66, 0xD6),
            accent_hover: Color32::from_rgb(0x00, 0x58, 0xBD),
            accent_soft: Color32::from_rgb(0x18, 0x2B, 0x49),
            accent_text: Color32::from_rgb(0x60, 0xA5, 0xFA),
            success: Color32::from_rgb(0x30, 0xD1, 0x58),
            success_bg: Color32::from_rgba_unmultiplied(48, 209, 88, 46),
            danger: Color32::from_rgb(0xFF, 0x45, 0x3A),
            danger_bg: Color32::from_rgba_unmultiplied(255, 69, 58, 51),
            warning: Color32::from_rgb(0xFF, 0xD6, 0x0A),
            warning_bg: Color32::from_rgba_unmultiplied(255, 214, 10, 41),
            media_surface: Color32::from_rgb(0x05, 0x08, 0x0F),
        }
    }

    pub const fn card_shadow(&self) -> Shadow {
        if self.dark_mode {
            Shadow {
                offset: [0, 6],
                blur: 18,
                spread: 0,
                color: Color32::from_black_alpha(72),
            }
        } else {
            Shadow {
                offset: [0, 4],
                blur: 14,
                spread: 0,
                color: Color32::from_black_alpha(16),
            }
        }
    }
}

/// Carrega fontes do sistema (Windows/Linux) com fallback seguro para eliminar glifos quebrados (`□`).
pub fn install_system_fonts(ctx: &Context) {
    let mut fonts = FontDefinitions::default();

    let primary_candidates: &[(&str, &str)] = if cfg!(target_os = "windows") {
        &[("voxa_segoe_ui", r"C:\Windows\Fonts\segoeui.ttf")]
    } else {
        &[
            (
                "voxa_noto_sans",
                "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            ),
            (
                "voxa_dejavu_sans",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            ),
            (
                "voxa_dejavu_sans_alt",
                "/usr/share/fonts/TTF/DejaVuSans.ttf",
            ),
        ]
    };

    let fallback_candidates: &[(&str, &str)] = if cfg!(target_os = "windows") {
        &[
            ("voxa_segoe_sym", r"C:\Windows\Fonts\seguisym.ttf"),
            ("voxa_segoe_emj", r"C:\Windows\Fonts\seguiemj.ttf"),
        ]
    } else {
        &[
            (
                "voxa_noto_sym2",
                "/usr/share/fonts/truetype/noto/NotoSansSymbols2-Regular.ttf",
            ),
            (
                "voxa_dejavu_fallback",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            ),
        ]
    };

    let mut installed_primary: Option<String> = None;
    for (name, path) in primary_candidates {
        if let Some(bytes) = try_read_font(path) {
            fonts
                .font_data
                .insert((*name).to_string(), Arc::new(FontData::from_owned(bytes)));
            installed_primary = Some((*name).to_string());
            break;
        }
    }

    let mut installed_fallbacks: Vec<String> = Vec::new();
    for (name, path) in fallback_candidates {
        if installed_primary.as_deref() == Some(*name) {
            continue;
        }
        if let Some(bytes) = try_read_font(path) {
            fonts
                .font_data
                .insert((*name).to_string(), Arc::new(FontData::from_owned(bytes)));
            installed_fallbacks.push((*name).to_string());
        }
    }

    if let Some(prop) = fonts.families.get_mut(&FontFamily::Proportional) {
        if let Some(primary) = installed_primary {
            prop.insert(0, primary);
        }
        let insert_idx = usize::from(!prop.is_empty());
        for (offset, fb) in installed_fallbacks.iter().enumerate() {
            let idx = (insert_idx + offset).min(prop.len());
            prop.insert(idx, fb.clone());
        }
    }

    if let Some(mono) = fonts.families.get_mut(&FontFamily::Monospace) {
        for fb in &installed_fallbacks {
            mono.push(fb.clone());
        }
    }

    ctx.set_fonts(fonts);
}

fn try_read_font(path: &str) -> Option<Vec<u8>> {
    let p = Path::new(path);
    if !p.is_file() {
        return None;
    }
    std::fs::read(p).ok().filter(|b| !b.is_empty())
}

/// Aplica o tema nativo Apple Liquid Glass ao contexto `egui` e retorna a paleta ativa.
pub fn apply_theme(ctx: &Context, dark_mode: bool) -> VoxaPalette {
    let palette = if dark_mode {
        VoxaPalette::dark()
    } else {
        VoxaPalette::light()
    };

    let mut style = Style::default();

    style.text_styles.insert(
        TextStyle::Heading,
        FontId::new(19.0, FontFamily::Proportional),
    );
    style
        .text_styles
        .insert(TextStyle::Body, FontId::new(14.0, FontFamily::Proportional));
    style.text_styles.insert(
        TextStyle::Button,
        FontId::new(13.5, FontFamily::Proportional),
    );
    style.text_styles.insert(
        TextStyle::Small,
        FontId::new(12.0, FontFamily::Proportional),
    );
    style.text_styles.insert(
        TextStyle::Monospace,
        FontId::new(12.5, FontFamily::Monospace),
    );

    style.spacing.item_spacing = Vec2::new(8.0, 8.0);
    style.spacing.button_padding = Vec2::new(12.0, 6.0);
    style.spacing.window_margin = Margin::same(14);
    style.spacing.menu_margin = Margin::same(8);
    style.spacing.interact_size = Vec2::new(36.0, 28.0);
    style.spacing.combo_height = 240.0;
    style.spacing.scroll.bar_width = 6.0;
    style.spacing.scroll.floating = true;
    style.spacing.scroll.handle_min_length = 28.0;

    let mut visuals = if dark_mode {
        Visuals::dark()
    } else {
        Visuals::light()
    };

    visuals.dark_mode = dark_mode;
    visuals.override_text_color = Some(palette.text_primary);
    visuals.panel_fill = palette.bg_canvas;
    visuals.window_fill = palette.bg_surface;
    visuals.faint_bg_color = palette.bg_surface_alt;
    visuals.extreme_bg_color = palette.bg_input;
    visuals.hyperlink_color = palette.accent_text;
    visuals.warn_fg_color = palette.warning;
    visuals.error_fg_color = palette.danger;

    visuals.window_corner_radius = CornerRadius::same(RADIUS_MD);
    visuals.menu_corner_radius = CornerRadius::same(RADIUS_SM);
    visuals.window_stroke = Stroke::new(1.0_f32, palette.border_strong);

    let shadow = palette.card_shadow();
    visuals.window_shadow = shadow;
    visuals.popup_shadow = shadow;

    visuals.selection.bg_fill = palette.accent_soft;
    visuals.selection.stroke = Stroke::new(1.0_f32, palette.accent);

    let widget_radius = CornerRadius::same(RADIUS_XS);

    visuals.widgets.noninteractive.bg_fill = palette.bg_surface;
    visuals.widgets.noninteractive.weak_bg_fill = palette.bg_surface_alt;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0_f32, palette.border);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, palette.text_secondary);
    visuals.widgets.noninteractive.corner_radius = widget_radius;

    visuals.widgets.inactive.bg_fill = palette.bg_control;
    visuals.widgets.inactive.weak_bg_fill = palette.bg_control;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, palette.border);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);
    visuals.widgets.inactive.corner_radius = widget_radius;

    visuals.widgets.hovered.bg_fill = palette.bg_control_hover;
    visuals.widgets.hovered.weak_bg_fill = palette.bg_control_hover;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, palette.border_strong);
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.2_f32, palette.text_primary);
    visuals.widgets.hovered.corner_radius = widget_radius;
    visuals.widgets.hovered.expansion = 0.0;

    visuals.widgets.active.bg_fill = palette.bg_control_active;
    visuals.widgets.active.weak_bg_fill = palette.bg_control_active;
    visuals.widgets.active.bg_stroke = Stroke::new(1.5_f32, palette.accent);
    visuals.widgets.active.fg_stroke = Stroke::new(1.5_f32, palette.text_primary);
    visuals.widgets.active.corner_radius = widget_radius;
    visuals.widgets.active.expansion = 0.0;

    visuals.widgets.open.bg_fill = palette.bg_control_active;
    visuals.widgets.open.weak_bg_fill = palette.bg_control_active;
    visuals.widgets.open.bg_stroke = Stroke::new(1.0_f32, palette.accent);
    visuals.widgets.open.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);
    visuals.widgets.open.corner_radius = widget_radius;

    style.visuals = visuals;
    let theme = if dark_mode {
        egui::Theme::Dark
    } else {
        egui::Theme::Light
    };
    ctx.set_theme(theme);
    ctx.set_style_of(theme, style);

    palette
}
