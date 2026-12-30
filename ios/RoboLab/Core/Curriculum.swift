import Foundation

/**
 Программа обучения. Читается из `shared/curriculum.json` — того же файла,
 который импортирует веб.

 Список уроков это содержимое продукта, и расходиться между платформами он
 права не имеет: ребёнок, увидевший на планшете урок, которого нет в вебе, —
 это не косметика, а сломанное обещание. Интерфейс у платформ свой, данные общие.
 */

struct Lesson: Decodable, Identifiable, Hashable {
    struct Video: Decodable, Hashable {
        let seconds: Int
    }

    let n: Int
    let id: String
    let title: String
    /// Одна фраза: что ребёнок построит. Её же читает вслух Бип.
    let about: String
    let emoji: String
    let video: Video
    /// Есть ли импортированная сборка и программа. Нет — урок виден, но заперт.
    let ready: Bool
    let model: String?
    let stages: [String]?

    var stageIds: [LessonStage] {
        stages?.compactMap(LessonStage.init(rawValue:)) ?? LessonStage.allCases
    }
}

struct Semester: Decodable {
    let id: String
    let n: Int
    let title: String
    let lessons: [Lesson]
}

enum Curriculum {
    static let semester: Semester = load("curriculum")
    static let dinosaurWorld: Semester = load("dinosaur-world")
    static let semesters: [Semester] = [dinosaurWorld, semester]
    static var allLessons: [Lesson] { semesters.flatMap(\.lessons) }

    static var lessons: [Lesson] { semester.lessons }

    static func lesson(id: String) -> Lesson? {
        allLessons.first { $0.id == id }
    }

    static func lesson(n: Int) -> Lesson? {
        lessons.first { $0.n == n }
    }

    private static func load(_ resource: String) -> Semester {
        guard let url = Bundle.main.url(forResource: resource, withExtension: "json",
                                        subdirectory: "shared")
                ?? Bundle.main.url(forResource: resource, withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(Semester.self, from: data) else {
            // Падать тут правильнее, чем показать ребёнку пустую карту: без
            // содержимого приложению нечего делать, и молчать об этом нельзя.
            fatalError("не найден shared/curriculum.json в бандле")
        }
        return decoded
    }
}
