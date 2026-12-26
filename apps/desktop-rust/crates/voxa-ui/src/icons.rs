use std::f32::consts::PI;

use egui::{
    Align2, Color32, CornerRadius, FontId, Painter, Pos2, Rect, Response, Sense, Shape, Stroke, Ui,
    Vec2,
};

use crate::theme::{VoxaPalette, RADIUS_XS};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VoxaIcon {
    Hash,
    Speaker,
    Mic,
    MicOff,
    Headphones,
    HeadphonesOff,
    Plus,
    Key,
    Copy,
    Refresh,
    Settings,
    Paperclip,
    Smile,
    Gif,
    Music,
    Soundpad,
    Send,
    Search,
    Edit,
    Trash,
    Check,
    Close,
    ChevronRight,
    ChevronDown,
    ChevronUp,
    ExternalLink,
    Logout,
    Users,
    Sun,
    Moon,
    Play,
    Pause,
    SkipNext,
    Stop,
    Heart,
    MessageCircle,
}

fn pt(rect: Rect, nx: f32, ny: f32) -> Pos2 {
    Pos2::new(
        rect.left() + rect.width() * nx,
        rect.top() + rect.height() * ny,
    )
}

fn arc_points(center: Pos2, radius: f32, start_rad: f32, end_rad: f32, steps: usize) -> Vec<Pos2> {
    (0..=steps)
        .map(|i| {
            let t = i as f32 / steps as f32;
            let a = start_rad + (end_rad - start_rad) * t;
            Pos2::new(center.x + radius * a.cos(), center.y + radius * a.sin())
        })
        .collect()
}

/// Desenha um ícone vetorial nítido centrado em `rect` usando `egui::Painter`.
pub fn paint_icon(painter: &Painter, rect: Rect, icon: VoxaIcon, color: Color32) {
    let sw = (rect.width().min(rect.height()) * 0.105).clamp(1.4, 2.2);
    let stroke = Stroke::new(sw, color);
    let c = rect.center();
    let r = rect.width().min(rect.height()) * 0.5;

    match icon {
        VoxaIcon::Hash => {
            painter.line_segment([pt(rect, 0.36, 0.18), pt(rect, 0.28, 0.82)], stroke);
            painter.line_segment([pt(rect, 0.72, 0.18), pt(rect, 0.64, 0.82)], stroke);
            painter.line_segment([pt(rect, 0.18, 0.38), pt(rect, 0.84, 0.38)], stroke);
            painter.line_segment([pt(rect, 0.16, 0.62), pt(rect, 0.82, 0.62)], stroke);
        }
        VoxaIcon::Speaker => {
            let poly = [
                pt(rect, 0.16, 0.38),
                pt(rect, 0.34, 0.38),
                pt(rect, 0.56, 0.20),
                pt(rect, 0.56, 0.80),
                pt(rect, 0.34, 0.62),
                pt(rect, 0.16, 0.62),
            ];
            painter.add(Shape::convex_polygon(poly.to_vec(), color, Stroke::NONE));
            let wave_center = pt(rect, 0.58, 0.50);
            let arc1 = arc_points(wave_center, r * 0.32, -0.75, 0.75, 8);
            let arc2 = arc_points(wave_center, r * 0.58, -0.82, 0.82, 10);
            painter.add(Shape::line(arc1, stroke));
            painter.add(Shape::line(arc2, stroke));
        }
        VoxaIcon::Mic | VoxaIcon::MicOff => {
            let cap = Rect::from_min_max(pt(rect, 0.37, 0.15), pt(rect, 0.63, 0.55));
            painter.rect_stroke(
                cap,
                CornerRadius::same(255),
                stroke,
                egui::StrokeKind::Middle,
            );
            let cradle = arc_points(pt(rect, 0.50, 0.48), r * 0.44, 0.10, PI - 0.10, 12);
            painter.add(Shape::line(cradle, stroke));
            painter.line_segment([pt(rect, 0.50, 0.70), pt(rect, 0.50, 0.85)], stroke);
            painter.line_segment([pt(rect, 0.34, 0.85), pt(rect, 0.66, 0.85)], stroke);
            if icon == VoxaIcon::MicOff {
                painter.line_segment([pt(rect, 0.18, 0.18), pt(rect, 0.82, 0.82)], stroke);
            }
        }
        VoxaIcon::Headphones | VoxaIcon::HeadphonesOff => {
            let band = arc_points(pt(rect, 0.50, 0.54), r * 0.66, PI, 2.0 * PI, 14);
            painter.add(Shape::line(band, stroke));
            let left_cup = Rect::from_min_max(pt(rect, 0.15, 0.52), pt(rect, 0.31, 0.80));
            let right_cup = Rect::from_min_max(pt(rect, 0.69, 0.52), pt(rect, 0.85, 0.80));
            painter.rect_stroke(
                left_cup,
                CornerRadius::same(4),
                stroke,
                egui::StrokeKind::Middle,
            );
            painter.rect_stroke(
                right_cup,
                CornerRadius::same(4),
                stroke,
                egui::StrokeKind::Middle,
            );
            if icon == VoxaIcon::HeadphonesOff {
                painter.line_segment([pt(rect, 0.18, 0.18), pt(rect, 0.82, 0.82)], stroke);
            }
        }
        VoxaIcon::Plus => {
            painter.line_segment([pt(rect, 0.50, 0.22), pt(rect, 0.50, 0.78)], stroke);
            painter.line_segment([pt(rect, 0.22, 0.50), pt(rect, 0.78, 0.50)], stroke);
        }
        VoxaIcon::Key => {
            painter.circle_stroke(pt(rect, 0.34, 0.42), r * 0.34, stroke);
            painter.line_segment([pt(rect, 0.48, 0.54), pt(rect, 0.82, 0.84)], stroke);
            painter.line_segment([pt(rect, 0.68, 0.72), pt(rect, 0.76, 0.64)], stroke);
            painter.line_segment([pt(rect, 0.76, 0.80), pt(rect, 0.84, 0.72)], stroke);
        }
        VoxaIcon::Copy => {
            let back = Rect::from_min_max(pt(rect, 0.34, 0.16), pt(rect, 0.82, 0.66));
            let front = Rect::from_min_max(pt(rect, 0.18, 0.34), pt(rect, 0.66, 0.84));
            painter.rect_stroke(
                back,
                CornerRadius::same(3),
                stroke,
                egui::StrokeKind::Middle,
            );
            painter.rect_stroke(
                front,
                CornerRadius::same(3),
                stroke,
                egui::StrokeKind::Middle,
            );
        }
        VoxaIcon::Refresh => {
            let arc = arc_points(c, r * 0.62, -0.35 * PI, 1.35 * PI, 16);
            painter.add(Shape::line(arc, stroke));
            let tip = pt(rect, 0.77, 0.27);
            painter.line_segment([tip, pt(rect, 0.60, 0.24)], stroke);
            painter.line_segment([tip, pt(rect, 0.81, 0.43)], stroke);
        }
        VoxaIcon::Settings => {
            painter.circle_stroke(c, r * 0.30, stroke);
            for i in 0..8 {
                let a = (i as f32) * PI * 0.25;
                let p0 = Pos2::new(c.x + r * 0.48 * a.cos(), c.y + r * 0.48 * a.sin());
                let p1 = Pos2::new(c.x + r * 0.74 * a.cos(), c.y + r * 0.74 * a.sin());
                painter.line_segment([p0, p1], stroke);
            }
        }
        VoxaIcon::Paperclip => {
            let pts = vec![
                pt(rect, 0.64, 0.30),
                pt(rect, 0.34, 0.60),
                pt(rect, 0.28, 0.68),
                pt(rect, 0.34, 0.78),
                pt(rect, 0.46, 0.78),
                pt(rect, 0.78, 0.44),
                pt(rect, 0.82, 0.32),
                pt(rect, 0.74, 0.22),
                pt(rect, 0.60, 0.22),
                pt(rect, 0.24, 0.58),
            ];
            painter.add(Shape::line(pts, stroke));
        }
        VoxaIcon::Smile => {
            painter.circle_stroke(c, r * 0.74, stroke);
            painter.circle_filled(pt(rect, 0.38, 0.43), (r * 0.10).max(1.2), color);
            painter.circle_filled(pt(rect, 0.62, 0.43), (r * 0.10).max(1.2), color);
            let smile = arc_points(pt(rect, 0.50, 0.52), r * 0.38, 0.22 * PI, 0.78 * PI, 10);
            painter.add(Shape::line(smile, stroke));
        }
        VoxaIcon::Gif => {
            let box_rect = rect.shrink2(Vec2::new(rect.width() * 0.06, rect.height() * 0.18));
            painter.rect_stroke(
                box_rect,
                CornerRadius::same(4),
                stroke,
                egui::StrokeKind::Middle,
            );
            painter.text(
                c,
                Align2::CENTER_CENTER,
                "GIF",
                FontId::proportional((rect.height() * 0.44).clamp(8.5, 11.0)),
                color,
            );
        }
        VoxaIcon::Music => {
            painter.line_segment([pt(rect, 0.36, 0.72), pt(rect, 0.36, 0.26)], stroke);
            painter.line_segment([pt(rect, 0.76, 0.64), pt(rect, 0.76, 0.18)], stroke);
            painter.line_segment([pt(rect, 0.36, 0.26), pt(rect, 0.76, 0.18)], stroke);
            painter.circle_filled(pt(rect, 0.29, 0.74), r * 0.18, color);
            painter.circle_filled(pt(rect, 0.69, 0.66), r * 0.18, color);
        }
        VoxaIcon::Soundpad => {
            let gap = rect.width() * 0.10;
            let cell = (rect.width() * 0.72 - gap) * 0.5;
            let start = Pos2::new(
                rect.left() + rect.width() * 0.14,
                rect.top() + rect.height() * 0.14,
            );
            for row in 0..2 {
                for col in 0..2 {
                    let min = Pos2::new(
                        start.x + col as f32 * (cell + gap),
                        start.y + row as f32 * (cell + gap),
                    );
                    painter.rect_stroke(
                        Rect::from_min_size(min, Vec2::splat(cell)),
                        CornerRadius::same(3),
                        stroke,
                        egui::StrokeKind::Middle,
                    );
                }
            }
        }
        VoxaIcon::Send => {
            let poly = [
                pt(rect, 0.18, 0.48),
                pt(rect, 0.84, 0.20),
                pt(rect, 0.58, 0.84),
                pt(rect, 0.46, 0.56),
            ];
            painter.add(Shape::line(
                vec![poly[0], poly[1], poly[2], poly[3], poly[0]],
                stroke,
            ));
            painter.line_segment([poly[3], poly[1]], stroke);
        }
        VoxaIcon::Search => {
            painter.circle_stroke(pt(rect, 0.44, 0.44), r * 0.46, stroke);
            painter.line_segment([pt(rect, 0.62, 0.62), pt(rect, 0.84, 0.84)], stroke);
        }
        VoxaIcon::Edit => {
            let pts = vec![
                pt(rect, 0.20, 0.80),
                pt(rect, 0.26, 0.60),
                pt(rect, 0.68, 0.18),
                pt(rect, 0.82, 0.32),
                pt(rect, 0.40, 0.74),
                pt(rect, 0.20, 0.80),
            ];
            painter.add(Shape::line(pts, stroke));
        }
        VoxaIcon::Trash => {
            painter.line_segment([pt(rect, 0.20, 0.28), pt(rect, 0.80, 0.28)], stroke);
            painter.line_segment([pt(rect, 0.38, 0.18), pt(rect, 0.62, 0.18)], stroke);
            let body = Rect::from_min_max(pt(rect, 0.28, 0.28), pt(rect, 0.72, 0.82));
            painter.rect_stroke(
                body,
                CornerRadius::same(2),
                stroke,
                egui::StrokeKind::Middle,
            );
            painter.line_segment([pt(rect, 0.43, 0.42), pt(rect, 0.43, 0.70)], stroke);
            painter.line_segment([pt(rect, 0.57, 0.42), pt(rect, 0.57, 0.70)], stroke);
        }
        VoxaIcon::Check => {
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.20, 0.52),
                    pt(rect, 0.42, 0.74),
                    pt(rect, 0.82, 0.28),
                ],
                stroke,
            ));
        }
        VoxaIcon::Close => {
            painter.line_segment([pt(rect, 0.24, 0.24), pt(rect, 0.76, 0.76)], stroke);
            painter.line_segment([pt(rect, 0.76, 0.24), pt(rect, 0.24, 0.76)], stroke);
        }
        VoxaIcon::ChevronRight => {
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.38, 0.24),
                    pt(rect, 0.64, 0.50),
                    pt(rect, 0.38, 0.76),
                ],
                stroke,
            ));
        }
        VoxaIcon::ChevronDown => {
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.24, 0.38),
                    pt(rect, 0.50, 0.64),
                    pt(rect, 0.76, 0.38),
                ],
                stroke,
            ));
        }
        VoxaIcon::ChevronUp => {
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.24, 0.62),
                    pt(rect, 0.50, 0.36),
                    pt(rect, 0.76, 0.62),
                ],
                stroke,
            ));
        }
        VoxaIcon::ExternalLink => {
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.46, 0.24),
                    pt(rect, 0.22, 0.24),
                    pt(rect, 0.22, 0.78),
                    pt(rect, 0.76, 0.78),
                    pt(rect, 0.76, 0.54),
                ],
                stroke,
            ));
            painter.line_segment([pt(rect, 0.56, 0.22), pt(rect, 0.80, 0.22)], stroke);
            painter.line_segment([pt(rect, 0.80, 0.22), pt(rect, 0.80, 0.46)], stroke);
            painter.line_segment([pt(rect, 0.48, 0.52), pt(rect, 0.80, 0.22)], stroke);
        }
        VoxaIcon::Logout => {
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.50, 0.20),
                    pt(rect, 0.22, 0.20),
                    pt(rect, 0.22, 0.80),
                    pt(rect, 0.50, 0.80),
                ],
                stroke,
            ));
            painter.line_segment([pt(rect, 0.44, 0.50), pt(rect, 0.82, 0.50)], stroke);
            painter.add(Shape::line(
                vec![
                    pt(rect, 0.66, 0.34),
                    pt(rect, 0.82, 0.50),
                    pt(rect, 0.66, 0.66),
                ],
                stroke,
            ));
        }
        VoxaIcon::Users => {
            painter.circle_stroke(pt(rect, 0.38, 0.34), r * 0.26, stroke);
            let body1 = arc_points(
                pt(rect, 0.38, 0.80),
                r * 0.44,
                PI + 0.25,
                2.0 * PI - 0.25,
                10,
            );
            painter.add(Shape::line(body1, stroke));
            painter.circle_stroke(pt(rect, 0.68, 0.38), r * 0.20, stroke);
            let body2 = arc_points(
                pt(rect, 0.68, 0.78),
                r * 0.32,
                PI + 0.45,
                2.0 * PI - 0.15,
                8,
            );
            painter.add(Shape::line(body2, stroke));
        }
        VoxaIcon::Sun => {
            painter.circle_stroke(c, r * 0.34, stroke);
            for i in 0..8 {
                let a = (i as f32) * PI * 0.25;
                let p0 = Pos2::new(c.x + r * 0.54 * a.cos(), c.y + r * 0.54 * a.sin());
                let p1 = Pos2::new(c.x + r * 0.78 * a.cos(), c.y + r * 0.78 * a.sin());
                painter.line_segment([p0, p1], stroke);
            }
        }
        VoxaIcon::Moon => {
            let outer = arc_points(c, r * 0.66, 0.30 * PI, 1.72 * PI, 16);
            let inner = arc_points(pt(rect, 0.62, 0.42), r * 0.52, 1.50 * PI, 0.50 * PI, 12);
            painter.add(Shape::line(outer, stroke));
            painter.add(Shape::line(inner, stroke));
        }
        VoxaIcon::Play => {
            let tri = vec![
                pt(rect, 0.30, 0.20),
                pt(rect, 0.80, 0.50),
                pt(rect, 0.30, 0.80),
            ];
            painter.add(Shape::convex_polygon(tri, color, Stroke::NONE));
        }
        VoxaIcon::Pause => {
            painter.rect_filled(
                Rect::from_min_max(pt(rect, 0.26, 0.22), pt(rect, 0.44, 0.78)),
                CornerRadius::same(2),
                color,
            );
            painter.rect_filled(
                Rect::from_min_max(pt(rect, 0.56, 0.22), pt(rect, 0.74, 0.78)),
                CornerRadius::same(2),
                color,
            );
        }
        VoxaIcon::SkipNext => {
            let tri = vec![
                pt(rect, 0.20, 0.22),
                pt(rect, 0.64, 0.50),
                pt(rect, 0.20, 0.78),
            ];
            painter.add(Shape::convex_polygon(tri, color, Stroke::NONE));
            painter.rect_filled(
                Rect::from_min_max(pt(rect, 0.68, 0.22), pt(rect, 0.80, 0.78)),
                CornerRadius::same(1),
                color,
            );
        }
        VoxaIcon::Stop => {
            painter.rect_filled(
                Rect::from_min_max(pt(rect, 0.24, 0.24), pt(rect, 0.76, 0.76)),
                CornerRadius::same(3),
                color,
            );
        }
        VoxaIcon::Heart => {
            let pts = vec![
                pt(rect, 0.50, 0.82),
                pt(rect, 0.18, 0.50),
                pt(rect, 0.22, 0.28),
                pt(rect, 0.38, 0.22),
                pt(rect, 0.50, 0.36),
                pt(rect, 0.62, 0.22),
                pt(rect, 0.78, 0.28),
                pt(rect, 0.82, 0.50),
                pt(rect, 0.50, 0.82),
            ];
            painter.add(Shape::line(pts, stroke));
        }
        VoxaIcon::MessageCircle => {
            let arc = arc_points(c, r * 0.68, -0.75 * PI, 0.82 * PI, 16);
            painter.add(Shape::line(arc, stroke));
            painter.line_segment([pt(rect, 0.26, 0.70), pt(rect, 0.20, 0.84)], stroke);
            painter.line_segment([pt(rect, 0.20, 0.84), pt(rect, 0.38, 0.78)], stroke);
        }
    }
}

/// Botão quadrado compacto com ícone vetorial e tooltip.
pub fn icon_button(
    ui: &mut Ui,
    palette: &VoxaPalette,
    icon: VoxaIcon,
    size: f32,
    tooltip: &str,
    active: bool,
) -> Response {
    let fg = if active {
        palette.accent_text
    } else {
        palette.text_secondary
    };
    let bg = if active {
        palette.accent_soft
    } else {
        Color32::TRANSPARENT
    };
    let bg_hover = if active {
        palette.accent_soft
    } else {
        palette.bg_control_hover
    };
    let border = if active { Some(palette.accent) } else { None };

    icon_button_styled(
        ui,
        icon,
        Vec2::splat(size),
        fg,
        bg,
        bg_hover,
        border,
        CornerRadius::same(RADIUS_XS),
        tooltip,
    )
}

#[allow(clippy::too_many_arguments)]
pub fn icon_button_styled(
    ui: &mut Ui,
    icon: VoxaIcon,
    size: Vec2,
    fg: Color32,
    bg: Color32,
    bg_hover: Color32,
    border: Option<Color32>,
    corner_radius: CornerRadius,
    tooltip: &str,
) -> Response {
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    if ui.is_rect_visible(rect) {
        let fill = if response.hovered() || response.is_pointer_button_down_on() {
            bg_hover
        } else {
            bg
        };
        if fill != Color32::TRANSPARENT {
            ui.painter().rect_filled(rect, corner_radius, fill);
        }
        if let Some(border_color) = border {
            ui.painter().rect_stroke(
                rect,
                corner_radius,
                Stroke::new(1.0_f32, border_color),
                egui::StrokeKind::Inside,
            );
        }
        let pad = (size.x.min(size.y) * 0.22).clamp(3.0, 9.0);
        let icon_rect = rect.shrink(pad);
        paint_icon(ui.painter(), icon_rect, icon, fg);
    }
    if tooltip.is_empty() {
        response
    } else {
        response.on_hover_text(tooltip)
    }
}
