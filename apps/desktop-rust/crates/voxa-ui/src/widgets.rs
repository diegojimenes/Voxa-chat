use egui::{
    Align, Align2, Button, Color32, CornerRadius, FontId, Frame, Layout, Margin, Response,
    RichText, Sense, Stroke, Ui, Vec2,
};

use crate::theme::VoxaPalette;

/// Renderiza um avatar circular colorido com iniciais centralizadas.
pub fn avatar_circle(ui: &mut Ui, initials: &str, bg_color: Color32, size: f32) -> Response {
    let (rect, response) = ui.allocate_exact_size(Vec2::splat(size), Sense::hover());

    if ui.is_rect_visible(rect) {
        let painter = ui.painter();
        let center = rect.center();
        let radius = size * 0.5;

        painter.circle_filled(center, radius, bg_color);
        painter.circle_stroke(
            center,
            radius - 0.5,
            Stroke::new(1.0_f32, Color32::from_white_alpha(36)),
        );

        let clean_initials: String = initials
            .trim()
            .chars()
            .take(2)
            .collect::<String>()
            .to_uppercase();

        let font_size = (size * 0.42).clamp(10.0, 28.0);
        painter.text(
            center,
            Align2::CENTER_CENTER,
            clean_initials,
            FontId::proportional(font_size),
            Color32::WHITE,
        );
    }

    response
}

/// Botão primário arredondado com cor de destaque do Voxa.
pub fn primary_button(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    ui.scope(|ui| {
        let visuals = ui.visuals_mut();
        visuals.widgets.inactive.weak_bg_fill = palette.accent;
        visuals.widgets.inactive.bg_fill = palette.accent;
        visuals.widgets.inactive.bg_stroke = Stroke::NONE;
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, Color32::WHITE);

        visuals.widgets.hovered.weak_bg_fill = palette.accent_hover;
        visuals.widgets.hovered.bg_fill = palette.accent_hover;
        visuals.widgets.hovered.bg_stroke = Stroke::NONE;
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, Color32::WHITE);

        visuals.widgets.active.weak_bg_fill = palette.accent_hover;
        visuals.widgets.active.bg_fill = palette.accent_hover;
        visuals.widgets.active.bg_stroke = Stroke::NONE;
        visuals.widgets.active.fg_stroke = Stroke::new(1.0_f32, Color32::WHITE);

        ui.add(
            Button::new(RichText::new(label).strong().color(Color32::WHITE))
                .corner_radius(CornerRadius::same(8))
                .min_size(Vec2::new(0.0, 32.0)),
        )
    })
    .inner
}

/// Botão secundário neutro com superfície elevada e borda sutil.
pub fn secondary_button(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    ui.scope(|ui| {
        let visuals = ui.visuals_mut();
        visuals.widgets.inactive.weak_bg_fill = palette.bg_surface;
        visuals.widgets.inactive.bg_fill = palette.bg_surface;
        visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, palette.border);
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);

        visuals.widgets.hovered.weak_bg_fill = palette.bg_surface_alt;
        visuals.widgets.hovered.bg_fill = palette.bg_surface_alt;
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, palette.accent);
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);

        visuals.widgets.active.weak_bg_fill = palette.bg_surface_alt;
        visuals.widgets.active.bg_fill = palette.bg_surface_alt;
        visuals.widgets.active.bg_stroke = Stroke::new(1.2_f32, palette.accent);
        visuals.widgets.active.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);

        ui.add(
            Button::new(RichText::new(label).color(palette.text_primary))
                .corner_radius(CornerRadius::same(8))
                .min_size(Vec2::new(0.0, 32.0)),
        )
    })
    .inner
}

/// Botão de ação destrutiva ou saída com destaque vermelho suave.
pub fn danger_button(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    ui.scope(|ui| {
        let danger_border = Color32::from_rgba_unmultiplied(
            palette.danger.r(),
            palette.danger.g(),
            palette.danger.b(),
            120,
        );

        let visuals = ui.visuals_mut();
        visuals.widgets.inactive.weak_bg_fill = palette.danger_bg;
        visuals.widgets.inactive.bg_fill = palette.danger_bg;
        visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, danger_border);
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.danger);

        visuals.widgets.hovered.weak_bg_fill = palette.danger;
        visuals.widgets.hovered.bg_fill = palette.danger;
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, palette.danger);
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, Color32::WHITE);

        visuals.widgets.active.weak_bg_fill = palette.danger;
        visuals.widgets.active.bg_fill = palette.danger;
        visuals.widgets.active.bg_stroke = Stroke::new(1.0_f32, palette.danger);
        visuals.widgets.active.fg_stroke = Stroke::new(1.0_f32, Color32::WHITE);

        ui.add(
            Button::new(RichText::new(label).strong())
                .corner_radius(CornerRadius::same(8))
                .min_size(Vec2::new(0.0, 32.0)),
        )
    })
    .inner
}

/// Pílula compacta de status (ex.: "Dono", "2/10", "Pronto", "editada").
pub fn status_badge(ui: &mut Ui, text: &str, fg: Color32, bg: Color32) -> Response {
    let border = Color32::from_rgba_unmultiplied(fg.r(), fg.g(), fg.b(), 48);

    Frame::new()
        .fill(bg)
        .stroke(Stroke::new(1.0_f32, border))
        .corner_radius(CornerRadius::same(255))
        .inner_margin(Margin::symmetric(8, 2))
        .show(ui, |ui| {
            ui.label(RichText::new(text).size(11.5).strong().color(fg));
        })
        .response
}

/// Banner de erro ou aviso com borda e fundo suaves.
pub fn alert_banner(
    ui: &mut Ui,
    palette: &VoxaPalette,
    message: &str,
    is_error: bool,
) -> Response {
    let (fg, bg, prefix) = if is_error {
        (palette.danger, palette.danger_bg, "Erro")
    } else {
        (palette.warning, palette.warning_bg, "Aviso")
    };

    let border = Color32::from_rgba_unmultiplied(fg.r(), fg.g(), fg.b(), 90);

    Frame::new()
        .fill(bg)
        .stroke(Stroke::new(1.0_f32, border))
        .corner_radius(CornerRadius::same(10))
        .inner_margin(Margin::symmetric(12, 9))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                status_badge(ui, prefix, fg, Color32::from_rgba_unmultiplied(fg.r(), fg.g(), fg.b(), 28));
                ui.label(RichText::new(message).color(fg));
            });
        })
        .response
}

/// Container padrão de card (claro ou escuro) com borda e padding consistentes.
pub fn card_frame(palette: &VoxaPalette) -> Frame {
    Frame::new()
        .fill(palette.bg_surface)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(12))
        .inner_margin(Margin::same(14))
}

/// Container destacado em verde suave para sala de voz conectada.
pub fn active_voice_card_frame(palette: &VoxaPalette) -> Frame {
    let border = Color32::from_rgba_unmultiplied(
        palette.success.r(),
        palette.success.g(),
        palette.success.b(),
        110,
    );

    Frame::new()
        .fill(palette.success_bg)
        .stroke(Stroke::new(1.0_f32, border))
        .corner_radius(CornerRadius::same(12))
        .inner_margin(Margin::same(12))
}

/// Cabeçalho de seção (ex.: "CONVERSAS" com ação opcional "+ Canal").
pub fn section_header(
    ui: &mut Ui,
    palette: &VoxaPalette,
    title: &str,
    action_label: Option<&str>,
) -> Option<Response> {
    let mut action_response = None;

    ui.horizontal(|ui| {
        ui.label(
            RichText::new(title.to_uppercase())
                .size(11.5)
                .strong()
                .color(palette.text_muted),
        );

        if let Some(label) = action_label {
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let response = ui.scope(|ui| {
                    let visuals = ui.visuals_mut();
                    visuals.widgets.inactive.weak_bg_fill = Color32::TRANSPARENT;
                    visuals.widgets.inactive.bg_fill = Color32::TRANSPARENT;
                    visuals.widgets.inactive.bg_stroke = Stroke::NONE;
                    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.accent);

                    visuals.widgets.hovered.weak_bg_fill = Color32::from_rgba_unmultiplied(
                        palette.accent.r(),
                        palette.accent.g(),
                        palette.accent.b(),
                        24,
                    );
                    visuals.widgets.hovered.bg_stroke = Stroke::NONE;
                    visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, palette.accent_hover);

                    ui.add(
                        Button::new(RichText::new(label).size(12.0).strong().color(palette.accent))
                            .corner_radius(CornerRadius::same(6))
                            .min_size(Vec2::new(0.0, 22.0)),
                    )
                })
                .inner;

                action_response = Some(response);
            });
        }
    });

    action_response
}