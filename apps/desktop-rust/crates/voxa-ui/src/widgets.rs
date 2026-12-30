use egui::{
    Align, Align2, Button, Color32, CornerRadius, FontId, Frame, Label, Layout, Margin, Pos2, Rect,
    Response, RichText, Sense, Stroke, Ui, Vec2,
};

use crate::icons::{paint_icon, VoxaIcon};
use crate::theme::{VoxaPalette, RADIUS_LG, RADIUS_MD, RADIUS_PILL, RADIUS_SM, RADIUS_XS};

const ZUNIR_BRAND_MARK_PNG: &[u8] = include_bytes!("../assets/zunir-mark.png");
const ZUNIR_HORIZONTAL_LIGHT_PNG: &[u8] = include_bytes!("../assets/zunir-horizontal-light.png");
const ZUNIR_HORIZONTAL_DARK_PNG: &[u8] = include_bytes!("../assets/zunir-horizontal-dark.png");

/// Marca oficial do Zunir (`zunir-mark.png`), preservando proporção original.
#[allow(dead_code)]
pub fn voxa_brand_mark(ui: &mut Ui, _palette: &VoxaPalette, height: f32) -> Response {
    let width = (height * (295.0 / 267.0)).round();
    ui.add(
        egui::Image::from_bytes("bytes://zunir-mark.png", ZUNIR_BRAND_MARK_PNG)
            .fit_to_exact_size(Vec2::new(width, height))
            .maintain_aspect_ratio(true),
    )
}

/// Logo horizontal oficial do Zunir adaptada ao tema (`light` no modo escuro, `dark` no modo claro).
pub fn voxa_brand_horizontal(ui: &mut Ui, palette: &VoxaPalette, height: f32) -> Response {
    let (uri, bytes, aspect) = if palette.dark_mode {
        (
            "bytes://zunir-horizontal-light.png",
            ZUNIR_HORIZONTAL_LIGHT_PNG,
            641.0 / 201.0,
        )
    } else {
        (
            "bytes://zunir-horizontal-dark.png",
            ZUNIR_HORIZONTAL_DARK_PNG,
            638.0 / 201.0,
        )
    };
    let width = (height * aspect).round();
    ui.add(
        egui::Image::from_bytes(uri, bytes)
            .fit_to_exact_size(Vec2::new(width, height))
            .maintain_aspect_ratio(true),
    )
}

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

        let font_size = (size * 0.42).clamp(9.5, 28.0);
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

/// Botão de espaço no rail esquerdo (`42x42px` quadrado arredondado + indicador vertical à esquerda).
pub fn space_rail_button(
    ui: &mut Ui,
    palette: &VoxaPalette,
    initials: &str,
    active: bool,
    tooltip: &str,
) -> Response {
    let row_size = Vec2::new(48.0, 42.0);
    let (outer_rect, response) = ui.allocate_exact_size(row_size, Sense::click());

    if ui.is_rect_visible(outer_rect) {
        let painter = ui.painter();
        let btn_rect = Rect::from_min_size(
            Pos2::new(outer_rect.left() + 6.0, outer_rect.top()),
            Vec2::splat(42.0),
        );

        if active {
            let indicator = Rect::from_center_size(
                Pos2::new(outer_rect.left() + 1.5, outer_rect.center().y),
                Vec2::new(3.0, 22.0),
            );
            painter.rect_filled(indicator, CornerRadius::same(RADIUS_PILL), palette.accent);
        }

        let (radius, fill, text_color, stroke) = if active {
            (
                CornerRadius::same(RADIUS_SM),
                palette.accent_solid,
                Color32::WHITE,
                None,
            )
        } else if response.hovered() {
            (
                CornerRadius::same(13),
                palette.bg_control_hover,
                palette.text_primary,
                Some(Stroke::new(1.0_f32, palette.border_strong)),
            )
        } else {
            (
                CornerRadius::same(14),
                palette.bg_control,
                palette.text_primary,
                Some(Stroke::new(1.0_f32, palette.border)),
            )
        };

        painter.rect_filled(btn_rect, radius, fill);
        if let Some(st) = stroke {
            painter.rect_stroke(btn_rect, radius, st, egui::StrokeKind::Inside);
        }

        let clean_initials: String = initials
            .trim()
            .chars()
            .take(2)
            .collect::<String>()
            .to_uppercase();

        painter.text(
            btn_rect.center(),
            Align2::CENTER_CENTER,
            clean_initials,
            FontId::proportional(13.0),
            text_color,
        );
    }

    response.on_hover_text(tooltip)
}

/// Item de canal de texto (`# nome`) com pílula suave no estado ativo e truncamento seguro.
pub fn channel_row_button(
    ui: &mut Ui,
    palette: &VoxaPalette,
    name: &str,
    active: bool,
) -> Response {
    let width = ui.available_width();
    let (rect, response) = ui.allocate_exact_size(Vec2::new(width, 34.0), Sense::click());

    if ui.is_rect_visible(rect) {
        let painter = ui.painter();
        let radius = CornerRadius::same(RADIUS_SM);
        let fill = if active {
            palette.bg_control_active
        } else if response.hovered() {
            palette.bg_control_hover
        } else {
            Color32::TRANSPARENT
        };

        if fill != Color32::TRANSPARENT {
            painter.rect_filled(rect, radius, fill);
        }
        if active {
            painter.rect_stroke(
                rect,
                radius,
                Stroke::new(1.0_f32, palette.border),
                egui::StrokeKind::Inside,
            );
        }

        let icon_rect = Rect::from_center_size(
            Pos2::new(rect.left() + 18.0, rect.center().y),
            Vec2::splat(14.0),
        );
        let icon_color = if active {
            palette.accent
        } else {
            palette.text_muted
        };
        paint_icon(painter, icon_rect, VoxaIcon::Hash, icon_color);

        let text_rect = Rect::from_min_max(
            Pos2::new(rect.left() + 30.0, rect.top()),
            Pos2::new(rect.right() - 10.0, rect.bottom()),
        );
        let mut child_ui = ui.new_child(
            egui::UiBuilder::new()
                .max_rect(text_rect)
                .layout(Layout::left_to_right(Align::Center)),
        );
        let text_color = if active {
            palette.text_primary
        } else {
            palette.text_secondary
        };
        let rt = if active {
            RichText::new(name).size(13.5).strong().color(text_color)
        } else {
            RichText::new(name).size(13.5).color(text_color)
        };
        child_ui.add(Label::new(rt).truncate().selectable(false));
    }

    response
}

/// Botão primário arredondado com alto contraste (WCAG AA via `accent_solid`).
pub fn primary_button(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    styled_primary_button(
        ui,
        palette,
        label,
        Vec2::new(0.0, 32.0),
        CornerRadius::same(RADIUS_XS),
    )
}

/// Botão primário pill ocupando 100% da largura disponível com texto perfeitamente centralizado.
pub fn primary_pill_full_width(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    let w = ui.available_width().max(80.0);
    let (rect, response) = ui.allocate_exact_size(Vec2::new(w, 32.0), Sense::click());
    if ui.is_rect_visible(rect) {
        let fill = if response.hovered() || response.is_pointer_button_down_on() {
            palette.accent_hover
        } else {
            palette.accent_solid
        };
        let painter = ui.painter();
        painter.rect_filled(rect, CornerRadius::same(RADIUS_PILL), fill);
        painter.text(
            rect.center(),
            Align2::CENTER_CENTER,
            label,
            FontId::proportional(13.0),
            Color32::WHITE,
        );
    }
    response
}

/// Botão secundário pill suave ocupando 100% da largura disponível com texto centralizado.
pub fn secondary_pill_full_width(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    let w = ui.available_width().max(80.0);
    let (rect, response) = ui.allocate_exact_size(Vec2::new(w, 32.0), Sense::click());
    if ui.is_rect_visible(rect) {
        let fill = if response.hovered() || response.is_pointer_button_down_on() {
            palette.bg_control_hover
        } else {
            palette.bg_surface
        };
        let border = if response.hovered() {
            palette.border_strong
        } else {
            palette.border
        };
        let painter = ui.painter();
        painter.rect_filled(rect, CornerRadius::same(RADIUS_PILL), fill);
        painter.rect_stroke(
            rect,
            CornerRadius::same(RADIUS_PILL),
            Stroke::new(1.0_f32, border),
            egui::StrokeKind::Inside,
        );
        painter.text(
            rect.center(),
            Align2::CENTER_CENTER,
            label,
            FontId::proportional(13.0),
            palette.text_primary,
        );
    }
    response
}

/// Barra limpa de nível de microfone (label discreto acima + barrinha arredondada de 6px).
pub fn mic_level_bar(ui: &mut Ui, palette: &VoxaPalette, level: f32) {
    let clamped = level.clamp(0.0, 1.0);
    ui.vertical(|ui| {
        ui.spacing_mut().item_spacing.y = 4.0;
        ui.label(
            RichText::new("Nível do microfone")
                .size(11.5)
                .color(palette.text_muted),
        );
        let w = ui.available_width().clamp(80.0, 240.0);
        let (rect, _) = ui.allocate_exact_size(Vec2::new(w, 6.0), Sense::hover());
        if ui.is_rect_visible(rect) {
            let painter = ui.painter();
            painter.rect_filled(rect, CornerRadius::same(RADIUS_PILL), palette.bg_control);
            let fill_w = (rect.width() * clamped).max(if clamped > 0.01 { 6.0 } else { 0.0 });
            if fill_w > 0.0 {
                let fill_rect = Rect::from_min_size(rect.min, Vec2::new(fill_w, rect.height()));
                painter.rect_filled(fill_rect, CornerRadius::same(RADIUS_PILL), palette.success);
            }
        }
    });
}

/// Botão primário full-width com raio padrão (ex.: login/cadastro).
pub fn primary_button_full_width(
    ui: &mut Ui,
    palette: &VoxaPalette,
    label: &str,
    height: f32,
) -> Response {
    let w = ui.available_width().max(80.0);
    styled_primary_button(
        ui,
        palette,
        label,
        Vec2::new(w, height),
        CornerRadius::same(RADIUS_SM),
    )
}

fn styled_primary_button(
    ui: &mut Ui,
    palette: &VoxaPalette,
    label: &str,
    min_size: Vec2,
    corner_radius: CornerRadius,
) -> Response {
    ui.scope(|ui| {
        let visuals = ui.visuals_mut();
        visuals.widgets.inactive.weak_bg_fill = palette.accent_solid;
        visuals.widgets.inactive.bg_fill = palette.accent_solid;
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
                .corner_radius(corner_radius)
                .min_size(min_size),
        )
    })
    .inner
}

/// Botão secundário neutro com superfície Liquid Glass e borda sutil.
pub fn secondary_button(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    ui.scope(|ui| {
        let visuals = ui.visuals_mut();
        visuals.widgets.inactive.weak_bg_fill = palette.bg_control;
        visuals.widgets.inactive.bg_fill = palette.bg_control;
        visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, palette.border);
        visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);

        visuals.widgets.hovered.weak_bg_fill = palette.bg_control_hover;
        visuals.widgets.hovered.bg_fill = palette.bg_control_hover;
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, palette.border_strong);
        visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);

        visuals.widgets.active.weak_bg_fill = palette.bg_control_active;
        visuals.widgets.active.bg_fill = palette.bg_control_active;
        visuals.widgets.active.bg_stroke = Stroke::new(1.2_f32, palette.accent);
        visuals.widgets.active.fg_stroke = Stroke::new(1.0_f32, palette.text_primary);

        ui.add(
            Button::new(RichText::new(label).color(palette.text_primary))
                .corner_radius(CornerRadius::same(RADIUS_XS))
                .min_size(Vec2::new(0.0, 30.0)),
        )
    })
    .inner
}

/// Botão secundário com ícone vetorial à esquerda e texto à direita.
pub fn icon_text_button(
    ui: &mut Ui,
    palette: &VoxaPalette,
    icon: VoxaIcon,
    label: &str,
    active: bool,
) -> Response {
    let fill = if active {
        palette.accent_soft
    } else {
        palette.bg_control
    };
    let fg = if active {
        palette.accent_text
    } else {
        palette.text_primary
    };
    let border = if active {
        palette.accent
    } else {
        palette.border
    };

    let galley = ui
        .painter()
        .layout_no_wrap(label.to_string(), FontId::proportional(13.0), fg);
    let size = Vec2::new(12.0 + 14.0 + 6.0 + galley.size().x + 12.0, 30.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());

    if ui.is_rect_visible(rect) {
        let painter = ui.painter();
        let bg = if response.hovered() && !active {
            palette.bg_control_hover
        } else {
            fill
        };
        let radius = CornerRadius::same(RADIUS_XS);
        painter.rect_filled(rect, radius, bg);
        painter.rect_stroke(
            rect,
            radius,
            Stroke::new(1.0_f32, border),
            egui::StrokeKind::Inside,
        );
        let icon_rect = Rect::from_center_size(
            Pos2::new(rect.left() + 18.0, rect.center().y),
            Vec2::splat(14.0),
        );
        paint_icon(painter, icon_rect, icon, fg);
        painter.galley(
            Pos2::new(rect.left() + 31.0, rect.center().y - galley.size().y * 0.5),
            galley,
            fg,
        );
    }

    response
}

/// Botão de ação destrutiva suave.
pub fn danger_button(ui: &mut Ui, palette: &VoxaPalette, label: &str) -> Response {
    styled_danger_button(
        ui,
        palette,
        label,
        Vec2::new(0.0, 30.0),
        CornerRadius::same(RADIUS_XS),
    )
}

fn styled_danger_button(
    ui: &mut Ui,
    palette: &VoxaPalette,
    label: &str,
    min_size: Vec2,
    corner_radius: CornerRadius,
) -> Response {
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
            Button::new(RichText::new(label).strong().color(palette.danger))
                .corner_radius(corner_radius)
                .min_size(min_size),
        )
    })
    .inner
}

/// Pílula compacta de status (ex.: "Dono", "0/10", "Pronto", "editada").
pub fn status_badge(ui: &mut Ui, text: &str, fg: Color32, bg: Color32) -> Response {
    let border = Color32::from_rgba_unmultiplied(fg.r(), fg.g(), fg.b(), 52);

    Frame::new()
        .fill(bg)
        .stroke(Stroke::new(1.0_f32, border))
        .corner_radius(CornerRadius::same(RADIUS_PILL))
        .inner_margin(Margin::symmetric(8, 2))
        .show(ui, |ui| {
            ui.label(RichText::new(text).size(11.5).strong().color(fg));
        })
        .response
}

/// Pílula compacta de reação em mensagens.
pub fn reaction_pill(
    ui: &mut Ui,
    palette: &VoxaPalette,
    emoji: &str,
    count: u32,
    reacted_by_me: bool,
) -> Response {
    let (bg, border, fg) = if reacted_by_me {
        (palette.accent_soft, palette.accent, palette.accent_text)
    } else {
        (palette.bg_control, palette.border, palette.text_secondary)
    };
    ui.scope(|ui| {
        let visuals = ui.visuals_mut();
        visuals.widgets.inactive.weak_bg_fill = bg;
        visuals.widgets.inactive.bg_fill = bg;
        visuals.widgets.inactive.bg_stroke = Stroke::new(1.0_f32, border);
        visuals.widgets.hovered.weak_bg_fill = palette.bg_control_hover;
        visuals.widgets.hovered.bg_fill = palette.bg_control_hover;
        visuals.widgets.hovered.bg_stroke = Stroke::new(1.0_f32, palette.border_strong);

        ui.add(
            Button::new(
                RichText::new(format!("{emoji} {count}"))
                    .size(11.5)
                    .color(fg),
            )
            .corner_radius(CornerRadius::same(RADIUS_PILL))
            .min_size(Vec2::new(0.0, 24.0)),
        )
    })
    .inner
}

/// Banner de erro ou aviso com borda e fundo suaves.
pub fn alert_banner(ui: &mut Ui, palette: &VoxaPalette, message: &str, is_error: bool) -> Response {
    let (fg, bg, prefix) = if is_error {
        (palette.danger, palette.danger_bg, "Erro")
    } else {
        (palette.warning, palette.warning_bg, "Aviso")
    };

    let border = Color32::from_rgba_unmultiplied(fg.r(), fg.g(), fg.b(), 95);

    Frame::new()
        .fill(bg)
        .stroke(Stroke::new(1.0_f32, border))
        .corner_radius(CornerRadius::same(RADIUS_SM))
        .inner_margin(Margin::symmetric(12, 8))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing.x = 8.0;
                status_badge(
                    ui,
                    prefix,
                    fg,
                    Color32::from_rgba_unmultiplied(fg.r(), fg.g(), fg.b(), 28),
                );
                ui.label(RichText::new(message).color(fg));
            });
        })
        .response
}

/// Container padrão de card Liquid Glass (`RADIUS_MD`).
pub fn card_frame(palette: &VoxaPalette) -> Frame {
    Frame::new()
        .fill(palette.bg_surface)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(RADIUS_MD))
        .inner_margin(Margin::same(14))
}

/// Container principal de painel/superfície (`RADIUS_LG`).
pub fn panel_surface_frame(palette: &VoxaPalette) -> Frame {
    Frame::new()
        .fill(palette.bg_surface)
        .stroke(Stroke::new(1.0_f32, palette.border))
        .corner_radius(CornerRadius::same(RADIUS_LG))
        .inner_margin(Margin::same(0))
}

/// Card de sala de voz (`RADIUS_MD`, `bg_control` normal / `success_bg` quando conectado).
pub fn voice_card_frame(palette: &VoxaPalette, active: bool) -> Frame {
    if active {
        active_voice_card_frame(palette)
    } else {
        Frame::new()
            .fill(palette.bg_control)
            .stroke(Stroke::new(1.0_f32, palette.border))
            .corner_radius(CornerRadius::same(RADIUS_MD))
            .inner_margin(Margin::symmetric(12, 10))
    }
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
        .corner_radius(CornerRadius::same(RADIUS_MD))
        .inner_margin(Margin::symmetric(12, 10))
}

/// Cabeçalho de seção anti-recorte: aloca ação à direita primeiro (`right_to_left`) e depois o título.
pub fn section_header(
    ui: &mut Ui,
    palette: &VoxaPalette,
    title: &str,
    action_label: Option<&str>,
) -> Option<Response> {
    let mut action_response = None;

    row_rtl(ui, |ui| {
        if let Some(label) = action_label {
            let response = ui
                .scope(|ui| {
                    let visuals = ui.visuals_mut();
                    visuals.widgets.inactive.weak_bg_fill = Color32::TRANSPARENT;
                    visuals.widgets.inactive.bg_fill = Color32::TRANSPARENT;
                    visuals.widgets.inactive.bg_stroke = Stroke::NONE;
                    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0_f32, palette.accent_text);

                    visuals.widgets.hovered.weak_bg_fill = palette.accent_soft;
                    visuals.widgets.hovered.bg_fill = palette.accent_soft;
                    visuals.widgets.hovered.bg_stroke = Stroke::NONE;
                    visuals.widgets.hovered.fg_stroke = Stroke::new(1.0_f32, palette.accent_text);

                    ui.add(
                        Button::new(
                            RichText::new(label)
                                .size(12.0)
                                .strong()
                                .color(palette.accent_text),
                        )
                        .corner_radius(CornerRadius::same(RADIUS_XS))
                        .min_size(Vec2::new(0.0, 22.0)),
                    )
                })
                .inner;
            action_response = Some(response);
        }

        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
            ui.add(
                Label::new(
                    RichText::new(title.to_uppercase())
                        .size(11.0)
                        .strong()
                        .color(palette.text_muted),
                )
                .truncate(),
            );
        });
    });

    action_response
}
/// Linha horizontal de altura fixa (uma única linha) com layout `right_to_left`.
/// Evita que `Layout::right_to_left` dentro de containers verticais herde 100% da altura do painel.
pub fn row_rtl<R>(ui: &mut Ui, add_contents: impl FnOnce(&mut Ui) -> R) -> egui::InnerResponse<R> {
    ui.horizontal(|ui| {
        ui.set_width(ui.available_width());
        ui.with_layout(Layout::right_to_left(Align::Center), add_contents)
            .inner
    })
}

/// Estado visual de conexão com o servidor para o indicador da barra lateral.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ServerConnectionStatus {
    Connected,
    Reconnecting,
    Offline,
}

impl ServerConnectionStatus {
    pub fn label(self) -> &'static str {
        match self {
            Self::Connected => "Conectado",
            Self::Reconnecting => "Reconectando",
            Self::Offline => "Offline",
        }
    }
}

/// Deriva o estado da conexão com o servidor a partir do estado real de sessão/realtime.
pub fn resolve_server_connection_status(
    is_authenticated: bool,
    realtime_connected: bool,
    status_banner: Option<&str>,
) -> ServerConnectionStatus {
    if !is_authenticated {
        return ServerConnectionStatus::Offline;
    }
    if realtime_connected {
        return ServerConnectionStatus::Connected;
    }
    if let Some(banner) = status_banner {
        let lower = banner.to_lowercase();
        if lower.contains("offline") || lower.contains("falha") {
            return ServerConnectionStatus::Offline;
        }
    }
    ServerConnectionStatus::Reconnecting
}

/// Formata o texto de tooltip com o status atual e o endereço do servidor.
pub fn server_connection_tooltip(
    status: ServerConnectionStatus,
    server_url: &str,
    status_banner: Option<&str>,
) -> String {
    let trimmed = server_url.trim();
    let display_server = if trimmed.is_empty() {
        "não configurado"
    } else {
        trimmed
    };
    match (
        status,
        status_banner.map(str::trim).filter(|s| !s.is_empty()),
    ) {
        (ServerConnectionStatus::Connected, _) => {
            format!("Status: {}\nServidor: {}", status.label(), display_server)
        }
        (_, Some(detail)) => format!(
            "Status: {}\nServidor: {}\nDetalhe: {}",
            status.label(),
            display_server,
            detail
        ),
        (_, None) => format!("Status: {}\nServidor: {}", status.label(), display_server),
    }
}

/// Indicador visual discreto do estado de conexão com o servidor (bolinha + rótulo opcional + tooltip).
pub fn server_connection_indicator(
    ui: &mut Ui,
    palette: &VoxaPalette,
    is_authenticated: bool,
    realtime_connected: bool,
    status_banner: Option<&str>,
    server_url: &str,
    compact: bool,
) -> Response {
    let status =
        resolve_server_connection_status(is_authenticated, realtime_connected, status_banner);
    let dot_color = match status {
        ServerConnectionStatus::Connected => palette.success,
        ServerConnectionStatus::Reconnecting => palette.warning,
        ServerConnectionStatus::Offline if is_authenticated => palette.danger,
        ServerConnectionStatus::Offline => palette.text_muted,
    };
    let tooltip = server_connection_tooltip(status, server_url, status_banner);

    let response = if compact {
        let (rect, resp) = ui.allocate_exact_size(Vec2::new(28.0, 20.0), Sense::hover());
        if ui.is_rect_visible(rect) {
            let painter = ui.painter();
            painter.rect_filled(rect, CornerRadius::same(RADIUS_PILL), palette.bg_control);
            painter.rect_stroke(
                rect,
                CornerRadius::same(RADIUS_PILL),
                Stroke::new(1.0_f32, palette.border),
                egui::StrokeKind::Inside,
            );
            painter.circle_filled(rect.center(), 4.5, dot_color);
        }
        resp
    } else {
        Frame::new()
            .fill(palette.bg_control)
            .stroke(Stroke::new(1.0_f32, palette.border))
            .corner_radius(CornerRadius::same(RADIUS_SM))
            .inner_margin(Margin::symmetric(10, 6))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal(|ui| {
                    ui.spacing_mut().item_spacing.x = 7.0;
                    let (dot_rect, _) = ui.allocate_exact_size(Vec2::splat(9.0), Sense::hover());
                    ui.painter()
                        .circle_filled(dot_rect.center(), 4.0, dot_color);
                    ui.add(
                        Label::new(
                            RichText::new(status.label())
                                .size(11.5)
                                .strong()
                                .color(palette.text_secondary),
                        )
                        .truncate(),
                    );
                });
            })
            .response
    };

    response.on_hover_text(tooltip)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_connected_reconnecting_and_offline_states() {
        assert_eq!(
            resolve_server_connection_status(true, true, None),
            ServerConnectionStatus::Connected
        );
        assert_eq!(
            resolve_server_connection_status(true, false, None),
            ServerConnectionStatus::Reconnecting
        );
        assert_eq!(
            resolve_server_connection_status(true, false, Some("Conexao realtime perdida.")),
            ServerConnectionStatus::Reconnecting
        );
        assert_eq!(
            resolve_server_connection_status(true, false, Some("Offline realtime: timeout")),
            ServerConnectionStatus::Offline
        );
        assert_eq!(
            resolve_server_connection_status(false, false, None),
            ServerConnectionStatus::Offline
        );
    }

    #[test]
    fn builds_tooltip_with_status_and_server_url() {
        let tip = server_connection_tooltip(
            ServerConnectionStatus::Connected,
            "https://api.zunir.app",
            None,
        );
        assert!(tip.contains("Conectado"));
        assert!(tip.contains("https://api.zunir.app"));

        let offline_tip = server_connection_tooltip(
            ServerConnectionStatus::Offline,
            "http://127.0.0.1:3101",
            Some("Offline realtime: refused"),
        );
        assert!(offline_tip.contains("Offline"));
        assert!(offline_tip.contains("http://127.0.0.1:3101"));
        assert!(offline_tip.contains("Offline realtime: refused"));
    }
}
