import Foundation

/// A separate, ephemeral launch mode. Release builds cannot enter it.
enum JourneyDemo {
    static var enabled: Bool {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains("-journey-demo")
        #else
        false
        #endif
    }

    static var reducedMotion: Bool {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains("-journey-reduce-motion")
        #else
        false
        #endif
    }
}

/// Presentation-only slots; curriculum IDs and hardware protocols stay untouched.
struct JourneyStop: Identifiable {
    let id: Int
    let title: String
    let lesson: Lesson?
    var month: Int { (id - 1) / 4 + 1 }
    var isBoss: Bool { lesson?.id == "t-rex" }
    var isCreative: Bool { id == 12 }
    /// Species geometry is independent of its position along the journey.
    var creatureKind: Int {
        switch lesson?.id {
        case "t-rex": return 10
        case "dino-x": return 11
        default: return id
        }
    }

    var discovery: String {
        switch lesson?.id {
        case "dimetrodon": return "Парус на спине и настоящая походка. Собери своего первого древнего робота!"
        case "sauropod": return "Длинная шея, сильные ноги. Научи этого великана делать первые шаги."
        case "plesiosaurus": return "Четыре ласта и длинная шея. Собери морского исследователя и оживи его движения!"
        case "stegosaurus": return "Пластины на спине и необычный хвост. Узнай, как оживает бронированный гигант."
        case "pteranodon": return "Расправь большие крылья и собери собственного покорителя древнего неба."
        case "parasaurolophus": return "Узнай героя по длинному гребню. Собери его и придумай программу движения."
        case "meganeura": return "Четыре крыла древней стрекозы. Исследуй, как детали передают движение."
        case "triceratops": return "Три рога, крепкий щит и твоя программа. Собери защитника древнего мира."
        case "meiolania": return "Панцирь и рогатая голова. Преврати детали в необычную древнюю черепаху."
        case "t-rex": return "Главный босс экспедиции! Собери могучего T. rex и оживи его. Здесь пригодится всё, чему ты научился."
        case "dino-x": return "Необычный динозавр для твоего следующего открытия. Собери, исследуй, оживи!"
        default: return "Каким будет твой динозавр? Придумай ему имя, собери из деталей WeDo и создай свою программу движения."
        }
    }

    var buildStepCount: Int? { lesson.flatMap { Self.buildCounts[$0.id] } }
    private static let buildCounts: [String: Int] = {
        var counts: [String: Int] = [:]
        for lesson in Curriculum.dinosaurWorld.lessons {
            guard let url = Bundle.main.resourceURL?.appendingPathComponent("web/lessons/\(lesson.id)/lesson.json"),
                  let data = try? Data(contentsOf: url),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let tabs = json["tabs"] as? [[String: Any]],
                  let steps = tabs.first(where: { $0["kind"] as? String == "build" })?["steps"] as? [Any] else { continue }
            counts[lesson.id] = steps.count
        }
        return counts
    }()

    static var all: [JourneyStop] {
        (1...12).map { n in
            let lesson = Curriculum.dinosaurWorld.lessons.first { $0.n == n }
            return JourneyStop(id: n, title: lesson?.title ?? "Создай своего дино", lesson: lesson)
        }
    }
}
