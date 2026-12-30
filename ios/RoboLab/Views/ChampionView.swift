import SwiftUI

/**
 Герой, нарисованный фигурами.

 Рисуем в системе координат 100×104 и масштабируем под запрошенный размер:
 внутри можно держать те же пропорции, что и в вебе, не пересчитывая каждую
 точку под размер вызова.

 Снаряжение по ступеням только добавляется и никогда не убирается: ребёнок
 должен узнавать своего героя, а не получать нового. Очки, шарф, плащ, корона.
 */
struct ChampionView: View {
    let champion: Champion
    var stage: Stage = 1
    var size: CGFloat = 96

    var body: some View {
        Canvas { context, canvasSize in
            let k = min(canvasSize.width / 100, canvasSize.height / 104)
            context.scaleBy(x: k, y: k)
            draw(in: &context)
        }
        .frame(width: size, height: size * 104 / 100)
        .accessibilityHidden(true)
    }

    private func draw(in context: inout GraphicsContext) {
        if stage >= 5 { aura(&context) }
        if stage >= 4 { cape(&context) }
        ears(&context)

        // Корпус, голова, лицо.
        context.fill(
            Path(roundedRect: CGRect(x: 30, y: 62, width: 40, height: 40), cornerRadius: 16),
            with: .color(champion.suitColor))
        context.fill(
            Path(ellipseIn: CGRect(x: 23, y: 15, width: 54, height: 54)),
            with: .color(champion.body))

        let ink = Color(hex: "10231a")
        context.fill(Path(ellipseIn: CGRect(x: 36.6, y: 35.6, width: 8.8, height: 8.8)), with: .color(ink))
        context.fill(Path(ellipseIn: CGRect(x: 54.6, y: 35.6, width: 8.8, height: 8.8)), with: .color(ink))

        var smile = Path()
        smile.move(to: CGPoint(x: 42, y: 52))
        smile.addQuadCurve(to: CGPoint(x: 58, y: 52), control: CGPoint(x: 50, y: 58.5))
        context.stroke(smile, with: .color(ink), style: .init(lineWidth: 3, lineCap: .round))

        gear(&context)
    }

    // MARK: - Отличия героев друг от друга

    private func ears(_ context: inout GraphicsContext) {
        func triangle(_ a: CGPoint, _ b: CGPoint, _ c: CGPoint, _ color: Color, opacity: Double = 1) {
            var p = Path()
            p.move(to: a); p.addLine(to: b); p.addLine(to: c); p.closeSubpath()
            context.fill(p, with: .color(color.opacity(opacity)))
        }

        switch champion.kind {
        case .cat:
            triangle(.init(x: 30, y: 24), .init(x: 26, y: 6), .init(x: 44, y: 16), champion.body)
            triangle(.init(x: 70, y: 24), .init(x: 74, y: 6), .init(x: 56, y: 16), champion.body)
        case .fox:
            triangle(.init(x: 28, y: 26), .init(x: 20, y: 4), .init(x: 46, y: 15), champion.body)
            triangle(.init(x: 72, y: 26), .init(x: 80, y: 4), .init(x: 54, y: 15), champion.body)
            triangle(.init(x: 29, y: 22), .init(x: 25, y: 11), .init(x: 38, y: 16), champion.accentDark, opacity: 0.5)
        case .bear:
            context.fill(Path(ellipseIn: CGRect(x: 17, y: 8, width: 22, height: 22)), with: .color(champion.body))
            context.fill(Path(ellipseIn: CGRect(x: 61, y: 8, width: 22, height: 22)), with: .color(champion.body))
        case .dino:
            triangle(.init(x: 38, y: 14), .init(x: 44, y: 4), .init(x: 50, y: 14), champion.accentDark)
            triangle(.init(x: 52, y: 12), .init(x: 58, y: 1), .init(x: 64, y: 12), champion.accentDark)
        case .robot:
            context.fill(Path(roundedRect: CGRect(x: 47, y: 4, width: 6, height: 12), cornerRadius: 3),
                         with: .color(champion.accentDark))
            context.fill(Path(ellipseIn: CGRect(x: 45, y: -1, width: 10, height: 10)),
                         with: .color(champion.accentDark))
            context.fill(Path(roundedRect: CGRect(x: 16, y: 38, width: 8, height: 16), cornerRadius: 4),
                         with: .color(champion.accentDark))
            context.fill(Path(roundedRect: CGRect(x: 76, y: 38, width: 8, height: 16), cornerRadius: 4),
                         with: .color(champion.accentDark))
        }
    }

    // MARK: - Снаряжение по ступеням

    private func aura(_ context: inout GraphicsContext) {
        context.stroke(Path(ellipseIn: CGRect(x: 1, y: 3, width: 98, height: 98)),
                       with: .color(Color(hex: "fbbf24").opacity(0.55)), lineWidth: 3)
    }

    private func cape(_ context: inout GraphicsContext) {
        var p = Path()
        p.move(to: .init(x: 26, y: 62))
        p.addQuadCurve(to: .init(x: 74, y: 62), control: .init(x: 50, y: 54))
        p.addLine(to: .init(x: 80, y: 100))
        p.addQuadCurve(to: .init(x: 20, y: 100), control: .init(x: 50, y: 108))
        p.closeSubpath()
        context.fill(p, with: .color(Color(hex: "ef4444").opacity(0.95)))
    }

    private func gear(_ context: inout GraphicsContext) {
        if stage >= 2 {
            // Очки: первое, что получает ученик, и первое, что заметно издалека.
            context.fill(Path(roundedRect: CGRect(x: 30, y: 33, width: 40, height: 14), cornerRadius: 7),
                         with: .color(champion.accentDark.opacity(0.92)))
            let glass = Color(hex: "e0f2fe")
            context.fill(Path(ellipseIn: CGRect(x: 36, y: 35, width: 10, height: 10)), with: .color(glass))
            context.fill(Path(ellipseIn: CGRect(x: 54, y: 35, width: 10, height: 10)), with: .color(glass))
        }
        if stage >= 3 {
            var scarf = Path()
            scarf.move(to: .init(x: 30, y: 66))
            scarf.addQuadCurve(to: .init(x: 70, y: 66), control: .init(x: 50, y: 76))
            scarf.addLine(to: .init(x: 70, y: 73))
            scarf.addQuadCurve(to: .init(x: 30, y: 73), control: .init(x: 50, y: 83))
            scarf.closeSubpath()
            context.fill(scarf, with: .color(Color(hex: "16a34a")))
        }
        if stage >= 4 {
            var badge = Path()
            badge.move(to: .init(x: 50, y: 74))
            badge.addLine(to: .init(x: 59, y: 79))
            badge.addLine(to: .init(x: 50, y: 85))
            badge.addLine(to: .init(x: 41, y: 79))
            badge.closeSubpath()
            context.fill(badge, with: .color(Color(hex: "fde68a")))
            context.stroke(badge, with: .color(champion.accentDark), lineWidth: 1.5)
        }
        if stage >= 5 {
            var crown = Path()
            crown.move(to: .init(x: 32, y: 14))
            crown.addLine(to: .init(x: 39, y: 23))
            crown.addLine(to: .init(x: 50, y: 10))
            crown.addLine(to: .init(x: 61, y: 23))
            crown.addLine(to: .init(x: 68, y: 14))
            crown.addLine(to: .init(x: 64, y: 29))
            crown.addLine(to: .init(x: 36, y: 29))
            crown.closeSubpath()
            context.fill(crown, with: .color(Color(hex: "fbbf24")))
            context.stroke(crown, with: .color(Color(hex: "b45309")),
                           style: .init(lineWidth: 2, lineJoin: .round))
        }
    }
}
