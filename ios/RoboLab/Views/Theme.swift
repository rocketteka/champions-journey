import SwiftUI
import UIKit

/**
 Оформление нативной части.

 Те же три правила, что и в вебе, и по той же причине — перед экраном ребёнок
 семи лет:

 1. Действие показывает иконка и цвет, подпись вторична.
 2. Палец восьмилетки шире курсора: ничего меньше 56pt, главное действие — 76.
 3. Зелёный значит «жми сюда» и больше ничего. Серый — «пока нельзя»,
    жёлтый — только звёзды-награды. Третьего акцента нет.

 Цвета совпадают с `src/ui/theme.css` намеренно: ребёнок ходит между планшетом
 и браузером, и «зелёный» обязан быть одним и тем же зелёным.
 */
enum Palette {
    static let green = both("1fa457", "25b862")
    static let greenBright = both("2fc26a", "3fd67c")
    static let greenDeep = both("16813f", "178a48")
    static let greenSoft = both("ddf5e6", "143b26")
    static let star = Color(hex: "ffc531")

    /// Фоны и текст — «Вершина» из `theme.css`, а не системные серые: рядом с
    /// вебом системный белый выглядел чужим экраном. Ночь — тёмно-синяя.
    static let bg = both("eef5fc", "0d1a30")
    static let card = both("ffffff", "17284a")
    static let line = both("d6e2ee", "2c4570")
    static let text = both("0f2540", "eaf2ff")
    static let muted = both("5b6f8a", "9db2d2")

    private static func both(_ light: String, _ dark: String) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(Color(hex: dark)) : UIColor(Color(hex: light)) })
    }
}

/**
 Тема, которую выбрали в вебе кнопкой «солнце/луна».

 Выбор живёт в localStorage страницы, а нативные экраны (мастерская, урок,
 кабинет) о нём не знали и шли за системой: веб тёмный, мастерская белая.
 Страница сообщает выбор через `ScreenBridge`, здесь он запоминается и
 ставится на все окна приложения — листы и `fullScreenCover` его наследуют.
 */
enum AppTheme {
    private static let key = "robolab.theme"

    @MainActor static func set(_ theme: String) {
        UserDefaults.standard.set(theme, forKey: key)
        apply()
    }

    @MainActor static func apply() {
        let style: UIUserInterfaceStyle = switch UserDefaults.standard.string(forKey: key) {
        case "dark": .dark
        case "light": .light
        default: .unspecified
        }
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
            for window in scene.windows { window.overrideUserInterfaceStyle = style }
        }
    }
}

extension Font {
    /// Скруглённый системный шрифт: он же стоит в детских приложениях Apple.
    static func rounded(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font {
        .system(size: size, weight: weight, design: .rounded)
    }
}

/// Крупная зелёная кнопка — главное действие экрана.
struct PrimaryButton: ButtonStyle {
    var big = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.rounded(big ? 21 : 17))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .frame(height: big ? 64 : 56)
            .background(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(Palette.green)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(Palette.greenDeep.opacity(0.35), lineWidth: 1)
            )
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(response: 0.28, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

/// Спокойная кнопка: не действие экрана, но и не «сломано».
struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.rounded(17, .semibold))
            .foregroundStyle(Palette.text)
            .frame(maxWidth: .infinity)
            .frame(height: 56)
            .background(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(Palette.card)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(Palette.line, lineWidth: 1)
            )
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(response: 0.28, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

/// Звёзды урока: три, и погашенные тоже видны — ребёнок должен понимать,
/// сколько ещё можно получить.
struct Stars: View {
    let count: Int
    var size: CGFloat = 13
    var total: Int = 3

    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<total, id: \.self) { i in
                Image(systemName: i < count ? "star.fill" : "star")
                    .font(.system(size: size, weight: .bold))
                    .foregroundStyle(i < count ? Palette.star : Palette.muted.opacity(0.35))
            }
        }
        .accessibilityLabel("\(count) из \(total) звёзд")
    }
}
