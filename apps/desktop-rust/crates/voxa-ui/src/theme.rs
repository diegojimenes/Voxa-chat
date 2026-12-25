use egui::{
    Color32, Context, CornerRadius, FontFamily, FontId, Margin, Shadow, Stroke, Style, TextStyle,
    Vec2, Visuals,
};

/// Paleta de cores oficial do Voxa Desktop (claro e escuro).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VoxaPalette {
    pub bg_canvas: Color32,
    pub bg_sidebar: Color32,
    pub bg_surface: Color32,
    pub bg_surface_alt: Color32,
    pub border: Color32,
    pub text_primary: Color32,
    pub text_secondary: Color32,
    pub text_muted: Color32,
    pub accent: Color32,
    pub accent_hover: Color32,
    pub success: Color32,
    pub success_bg: Color32,
    pub danger: Color32,
    pub danger_bg: Color32,
    pub warning: Color32,
    pub warning_bg: Color32,
}

impl VoxaPalette {
    /// Paleta clara inspirada na identidade visual limpa do Voxa.
    pub const fn light() -> Self {
        Self {
            bg_canvas: Color32::from_rgb(0xF4, 0xF6, 0xFA),
            bg_sidebar: Color32::from_rgb(0xED, 0xF1, 0xF7),
            bg_surface: Color32::from_rgb(0xFF, 0xFF, 0xFF),
            bg_surface_alt: Color32::from_rgb(0xF8, 0xFA, 0xFC),
            border: Color32::from_rgb(0xE2, 0xE8, 0xF0),
            text_primary: Color32::from_rgb(0x0F, 0x17, 0x2A),
            text_secondary: Color32::from_rgb(0x33, 0x41, 0x55),
            text_muted: Color32::from_rgb(0x64, 0x74, 0x8B),
            accent: Color32::from_rgb(0x0A, 0x66, 0xE2),
            accent_hover: Color32::from_rgb(0x08, 0x52, 0xB8),
            success: Color32::from_rgb(0x15, 0x80, 0x3D),
            success_bg: Color32::from_rgb(0xEC, 0xFD, 0xF3),
            danger: Color32::from_rgb(0xDC, 0x26, 0x26),
            danger_bg: Color32::from_rgb(0xFE, 0xF2, 0xF2),
            warning: Color32::from_rgb(0xB4, 0x53, 0x09),
            warning_bg: Color32::from_rgb(0xFF, 0xFB, 0xEB),
        }
    }

    /// Paleta escura moderna com alto contraste e superfícies em ardósia.
    pub const fn dark() -> Self {
        Self {
            bg_canvas: Color32::from_rgb(0x0F, 0x17, 0x2A),
            bg_sidebar: Color32::from_rgb(0x13, 0x1D, 0x33),
            bg_surface: Color32::from_rgb(0x1E, 0x29, 0x3B),
            bg_surface_alt: Color32::from_rgb(0x27, 0x34, 0x49),
            border: Color32::from_rgb(0x33, 0x41, 0x55),
            text_primary: Color32::from_rgb(0xF8, 0xFA, 0xFC),
            text_secondary: Color32::from_rgb(0xCB, 0xD5, 0xE1),
            text_muted: Color32::from_rgb(0x94, 0xA3, 0xB8),
            accent: Color32::from_rgb(0x3B, 0x82, 0xF6),
            accent_hover: Color32::from_rgb(0x25, 0x63, 0xEB),
            success: Color32::from_rgb(0x4A, 0xDE, 0x80),
            success_bg: Color32::from_rgb(0x0F, 0x2D, 0x1E),
            danger: Color32::from_rgb(0xF8, 0x71, 0x71),
            danger_bg: Color32::from_rgb(0x32, 0x16, 0x1B),
            warning: Color32::from_rgb(0xFB, 0xBF, 0x24),
            warning_bg: Color32::from_rgb(0x33, 0x25, 0x10),
        }
    }
}

/// Aplica o tema nativo do Voxa ao contexto `egui` e retorna a paleta ativa.
pub fn apply_theme(ctx: &Context, dark_mode: bool) -> VoxaPalette {
    let palette = if dark_mode {
        VoxaPalette::dark()
    } else {
        VoxaPalette::light()
    };

    let mut style = Style::default();

    // Tipografia confortável e legível para desktop Windows e Linux.
    style.text_styles.insert(
        TextStyle::Heading,
        FontId::new(20.0, FontFamily::Proportional),
    );
    style
        .text_styles
        .insert(TextStyle::Body, FontId::new(14.0, FontFamily::Proportional));
    style.text_styles.insert(
        TextStyle::Button,
        FontId::new(14.0, FontFamily::Proportional),
    );
    style.text_styles.insert(
        TextStyle::Small,
        FontId::new(12.0, FontFamily::Proportional),
    );
    style.text_styles.insert(
        TextStyle::Monospace,
        FontId::new(13.0, FontFamily::Monospace),
    );

    // Espaçamentos consistentes e arejados.
    style.spacing.item_spacing = Vec2::new(8.0, 8.0);
    style.spacing.button_padding = Vec2::new(12.0, 6.0);
    style.spacing.window_margin = Margin::same(14);
    style.spacing.menu_margin = Margin::same(8);
    style.spacing.interact_size = Vec2::new(40.0, 30.0);
    style.spacing.combo_height = 240.0;
    style.spacing.scroll.bar_width = 7.0;
    style.spacing.scroll.handle_min_length = 28.0;

    // Visuals alinhados à paleta Voxa.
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
    visuals.extreme_bg_color = if dark_mode {
        Color32::from_rgb(0x0B, 0x11, 0x20)
    } else {
        Color32::from_rgb(0xFF, 0xFF, 0xFF)
    };
    visuals.code_bg_color = palette.bg_surface_alt;
    visuals.hyperlink_color = palette.accent;
    visuals.warn_fg_color = palette.warning;
    visuals.error_fg_color = palette.danger;

    visuals.window_corner_radius = CornerRadius::same(12);
    visuals.menu_corner_radius = CornerRadius::same(10);
    visuals.window_stroke = Stroke::new(1.0_f32, palette.border);

    let shadow_alpha = if dark_mode { 90 } else { 22 };
    visuals.window_shadow = Shadow {
        offset: [0, 4],
        blur: 16,
        spread: 0,
        color: Color32::from_black_alpha(shadow_alpha),
    };
    visuals.popup_shadow = Shadow {
        offset: [0, 4],
        blur: 12,
        spread: 0,
        color: Color32::from_black_alpha(shadow_alpha),
    };

    visuals.selection.bg_fill = Color32::from_rgba_unmultiplied(
        palette.accent.r(),
        palette.accent.g(),
        palette.accent.b(),
        if dark_mode { 72 } else { 38 },
    );
    visuals.selection.stroke = Stroke::new(1.0_f32, palette.accent);

    // Estados de widgets interativos e não interativos.
    let widget_radius = CornerRadius::same(8);

    visuals.widgets.noninteractive.bg_fill = palette.bg_surface;
    visuals.widgets.noninteractive.weak_bg_fill = palette.bg_surface_alt;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0_f32, palette.border);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0_f32, palette.text_secondary);
    visuals.widgets.noninteractive.corner_radius = widget_radius;

    visuals.widgets.inactive.bg_fill = palette.bg_surface;
    visuals.widgets.inactive.weak_bg_fill = palette.bg_surface_alt;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, palette.border);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);
    visuals.widgets.inactive.corner_radius = widget_radius;

    visuals.widgets.hovered.bg_fill = palette.bg_surface_alt;
    visuals.widgets.hovered.weak_bg_fill = palette.bg_surface_alt;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, palette.accent);
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.2_f32, palette.text_primary);
    visuals.widgets.hovered.corner_radius = widget_radius;
    visuals.widgets.hovered.expansion = 0.0;

    visuals.widgets.active.bg_fill = palette.bg_surface_alt;
    visuals.widgets.active.weak_bg_fill = palette.bg_surface_alt;
    visuals.widgets.active.bg_stroke = Stroke::new(1.5_f32, palette.accent);
    visuals.widgets.active.fg_stroke = Stroke::new(1.5_f32, palette.text_primary);
    visuals.widgets.active.corner_radius = widget_radius;
    visuals.widgets.active.expansion = 0.0;

    visuals.widgets.open.bg_fill = palette.bg_surface_alt;
    visuals.widgets.open.weak_bg_fill = palette.bg_surface_alt;
    visuals.widgets.open.bg_stroke = Stroke::new(1.0_f32, palette.accent);
    visuals.widgets.open.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);
    visuals.widgets.open.corner_radius = widget_radius;

    style.visuals = visuals;
    ctx.set_style(style);

    palette
}