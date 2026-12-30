import SwiftUI

/**
 Один урок на карте.

 Уроки идут не столбиком, а змейкой: на телефоне ровный столбец из двенадцати
 одинаковых квадратов читается как список настроек, а змейка — как дорога.
 Ради этого же между узлами нарисована линия: она превращает двенадцать
 значков в один путь.

 Запертый урок не спрятан и не выглядит сломанным. Он серый и с замком —
 видно, что он есть, видно, что до него ещё идти. Прятать нельзя: исчезнет
 вершина, ради которой ребёнок лезет.
 */
struct LessonNode: View {
    enum Side { case leading, trailing }

    let lesson: Lesson
    let stars: Int
    let unlocked: Bool
    let isCurrent: Bool
    /// Открыт и содержимое готово. Открытый, но неготовый урок — это «скоро»,
    /// и он не должен выглядеть как приглашение нажать.
    let playable: Bool
    let side: Side
    let connectsDown: Bool
    let champion: Champion
    let stage: Stage
    let pulse: Bool
    let tap: () -> Void

    private var size: CGFloat { isCurrent ? 104 : 84 }
    private var done: Bool { stars == lesson.stageIds.count }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 14) {
                if side == .trailing { label; Spacer(minLength: 0) } else { Spacer(minLength: 0) }
                tile
                if side == .leading { label } else { Spacer(minLength: 0) }
            }
            .padding(.horizontal, 20)

            if connectsDown {
                Connector(from: side)
                    .stroke(Palette.line, style: .init(lineWidth: 5, lineCap: .round))
                    .frame(height: 54)
                    .padding(.horizontal, 20)
            }
        }
    }

    private var tile: some View {
        Button(action: tap) {
            ZStack {
                RoundedRectangle(cornerRadius: 26, style: .continuous)
                    .fill(fill)
                    .overlay(
                        RoundedRectangle(cornerRadius: 26, style: .continuous)
                            .stroke(border, lineWidth: isCurrent && playable ? 3 : 1.5)
                    )
                    .shadow(color: isCurrent && playable ? Palette.green.opacity(0.28) : .black.opacity(0.05),
                            radius: isCurrent && playable ? 16 : 5, y: isCurrent && playable ? 7 : 2)

                lessonArtwork
                    .frame(width: isCurrent ? 84 : 66, height: isCurrent ? 84 : 66)
                    .opacity(unlocked ? 1 : 0.32)
                    .saturation(unlocked ? 1 : 0)

                if !unlocked {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(.white)
                        .padding(7)
                        .background(Circle().fill(Palette.muted))
                        .offset(x: size / 2 - 10, y: size / 2 - 10)
                }

                // Номер урока: ребёнок не читает название, но считать умеет.
                Text("\(lesson.n)")
                    .font(.rounded(15))
                    .foregroundStyle(unlocked && playable ? .white : Palette.muted)
                    .frame(width: 30, height: 30)
                    .background(Circle().fill(unlocked && playable ? Palette.green : Palette.line))
                    .offset(x: -size / 2 + 8, y: -size / 2 + 8)

                // Герой стоит на текущем уроке — это и есть «ты здесь».
                //
                // Ставим его со стороны, противоположной подписи: иначе он
                // наезжает на название урока, и вместо «я тут» получается каша
                // ровно на том узле, который важнее прочих.
                if isCurrent {
                    ChampionView(champion: champion, stage: stage, size: 44)
                        .offset(x: side == .leading ? -(size / 2 + 10) : (size / 2 + 10),
                                y: size / 2 - 26)
                        .scaleEffect(pulse ? 1.05 : 1, anchor: .bottom)
                }
            }
            .frame(width: size, height: size)
            .scaleEffect(isCurrent && playable && pulse ? 1.03 : 1)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Урок \(lesson.n). \(lesson.title)")
        .accessibilityHint(unlocked ? lesson.about : "Пока закрыт. Пройди предыдущий урок.")
    }

    @ViewBuilder private var lessonArtwork: some View {
        if let url = Bundle.main.url(forResource: "lesson-\(lesson.id)", withExtension: "png", subdirectory: "web/art"),
           let image = UIImage(contentsOfFile: url.path) {
            Image(uiImage: image).resizable().scaledToFit()
        } else {
            Text(lesson.emoji).font(.system(size: isCurrent ? 44 : 34))
        }
    }

    private var label: some View {
        VStack(alignment: side == .leading ? .leading : .trailing, spacing: 5) {
            Text(lesson.title)
                .font(.rounded(isCurrent ? 17 : 15, .semibold))
                .foregroundStyle(unlocked ? Palette.text : Palette.muted)
                .multilineTextAlignment(side == .leading ? .leading : .trailing)
                .fixedSize(horizontal: false, vertical: true)

            Stars(count: stars, total: lesson.stageIds.count)

            if !lesson.ready && unlocked && stars == 0 {
                Text("скоро")
                    .font(.rounded(11, .semibold))
                    .foregroundStyle(Palette.muted)
                    .padding(.horizontal, 8).padding(.vertical, 3)
                    .background(Capsule().fill(Palette.line.opacity(0.5)))
            }
        }
        .frame(maxWidth: 150, alignment: side == .leading ? .leading : .trailing)
    }

    private var fill: Color {
        if done { return Palette.greenSoft }
        // Зелёным подсвечиваем только то, что можно нажать: зелёный в этом
        // продукте значит «жми сюда», и красить им «скоро» — обман.
        if isCurrent && playable { return Palette.greenSoft }
        return unlocked ? Palette.card : Palette.card.opacity(0.6)
    }

    private var border: Color {
        if isCurrent && playable { return Palette.green }
        if done { return Palette.green.opacity(0.45) }
        return Palette.line
    }
}

/// Линия между узлами: уходит вниз и переходит на противоположную сторону.
private struct Connector: Shape {
    let from: LessonNode.Side

    func path(in rect: CGRect) -> Path {
        let startX = from == .leading ? rect.width * 0.22 : rect.width * 0.78
        let endX = from == .leading ? rect.width * 0.78 : rect.width * 0.22
        var p = Path()
        p.move(to: CGPoint(x: startX, y: 0))
        p.addCurve(
            to: CGPoint(x: endX, y: rect.height),
            control1: CGPoint(x: startX, y: rect.height * 0.55),
            control2: CGPoint(x: endX, y: rect.height * 0.45)
        )
        return p
    }
}
