import SwiftUI

/**
 Чемпион — герой ребёнка на карте пути.

 Кто есть кто и какого он цвета, лежит в `shared/champions.json` вместе с вебом.
 А вот рисуется он здесь заново, фигурами SwiftUI, а не тем же SVG: у героя
 своя анимация появления, он масштабируется без растра и попадает в системный
 рендер вместе со всей остальной картой. Переносить сюда веб-разметку ради
 «одинаковости» значило бы получить на iPhone страницу вместо приложения.
 */

enum ChampionKind: String, Decodable {
    case robot, cat, fox, bear, dino
}

struct Champion: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let kind: ChampionKind
    /// Основной цвет героя и его тёмный оттенок для деталей.
    let color: String
    let dark: String
    /// Цвет комбинезона.
    let suit: String

    var body: Color { Color(hex: color) }
    var accentDark: Color { Color(hex: dark) }
    var suitColor: Color { Color(hex: suit) }
}

/// Ступень роста: 1…5. Пять на двенадцать уроков — реже незаметно, чаще
/// обесценивается.
typealias Stage = Int

enum Champions {
    private struct File: Decodable {
        let champions: [Champion]
        let stageNames: [String: String]
    }

    private static let file: File = {
        guard let url = Bundle.main.url(forResource: "champions", withExtension: "json",
                                        subdirectory: "shared")
                ?? Bundle.main.url(forResource: "champions", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(File.self, from: data) else {
            fatalError("не найден shared/champions.json в бандле")
        }
        return decoded
    }()

    static var all: [Champion] { file.champions }
    static var first: Champion { file.champions[0] }
    static let defaultId = "bolt"

    static func named(_ id: String) -> Champion {
        all.first { $0.id == id } ?? first
    }

    static func stageName(_ stage: Stage) -> String {
        file.stageNames["\(stage)"] ?? ""
    }

    /// Ступень по числу пройденных уроков. Двенадцать уроков на пять ступеней.
    static func stage(done: Int) -> Stage {
        switch done {
        case 0...1: return 1
        case 2...4: return 2
        case 5...7: return 3
        case 8...10: return 4
        default: return 5
        }
    }

    /// Сколько уроков осталось до следующей ступени. 0 — уже на вершине.
    static func toNextStage(done: Int) -> Int {
        for threshold in [2, 5, 8, 11] where done < threshold {
            return threshold - done
        }
        return 0
    }
}

extension Color {
    /// Цвета приезжают из общего JSON строками вида `#7dd3fc`.
    init(hex: String) {
        let raw = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        let value = UInt64(raw, radix: 16) ?? 0
        self.init(
            .sRGB,
            red: Double((value >> 16) & 0xff) / 255,
            green: Double((value >> 8) & 0xff) / 255,
            blue: Double(value & 0xff) / 255,
            opacity: 1
        )
    }
}
