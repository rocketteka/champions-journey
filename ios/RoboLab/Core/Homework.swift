import Foundation

/**
 Домашнее задание — в том смысле, в каком оно бывает у родителя, а не у ребёнка.

 Родитель заходит не любоваться графиком, а с одним вопросом: «мне сейчас надо
 что-то делать?». Ответ почти всегда один из четырёх: ничего, помочь с текущей
 частью урока, напечатать деталь, или ребёнок застрял и его пора позвать. Экран
 обязан отвечать именно этим, а не списком из двенадцати уроков, в котором
 ответ надо искать.

 Подсказки написаны под каждую часть отдельно, и главное в них — чего делать не
 надо. Взрослый, который собирает модель за ребёнка, рушит ровно тот навык, за
 который заплатил.
 */
struct HelpItem: Identifiable {
    let id: String
    let title: String
    let text: String
    let emoji: String
    /// Срочное показываем первым и подсвечиваем.
    let urgent: Bool
}

enum Homework {
    /// Столько дней без единого захода — это уже не пауза, а остановка.
    static let idleDays = 5
    /// Столько дней на одной и той же части — похоже, ребёнок застрял.
    static let stuckDays = 3

    private static let howToHelp: [LessonStage: (String, String, String)] = [
        .watch: ("Посмотреть ролик", "🎬",
                 "Три минуты рядом: посмотрите вместе и спросите, что в этой модели будет двигаться. Ответ на этот вопрос — половина урока."),
        .build: ("Собрать модель", "🧱",
                 "Собирать за ребёнка не надо — от этого урок теряет смысл. Настоящая помощь другая: найти в коробке нужную деталь и положить рядом. Разбор коробки съедает больше времени, чем сама сборка."),
        .code: ("Написать программу", "🧩",
                "Если программа не запускается, дело почти всегда в железе, а не в блоках: хаб должен быть включён — кнопка мигает белым, — мотор воткнут в порт, батарейки живые. Логику дайте разобрать самому."),
    ]

    /// Какая часть урока идёт сейчас. Совпадает с тем, куда попадёт ребёнок.
    static func stageNow(_ progress: Progress, lessonId: String) -> LessonStage {
        progress.nextStage(lessonId)
    }

    private static func daysSince(_ date: Date) -> Int {
        Calendar.current.dateComponents([.day], from: date, to: .now).day ?? 0
    }

    /// Последний день, когда ребёнок хоть что-то делал.
    static func lastActive(_ stats: StudyStats) -> Date? {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return stats.days.filter { $0.value > 0 }.keys.sorted().last.flatMap(f.date(from:))
    }

    /**
     Всё, чем родитель может помочь прямо сейчас, срочное сверху.

     Пустым список не бывает: «делать ничего не надо» — это тоже ответ, и его
     надо сказать вслух. Экран, который в спокойный день выглядит пустым,
     читается как сломанный.
     */
    static func items(progress: Progress, stats: StudyStats, printable: Int) -> [HelpItem] {
        var out: [HelpItem] = []
        let done = progress.doneCount
        let all = Curriculum.lessons.count
        let lesson = Curriculum.lesson(n: progress.currentLessonN)

        if let last = lastActive(stats) {
            let idle = daysSince(last)
            if idle >= idleDays {
                out.append(HelpItem(
                    id: "idle",
                    title: "Не занимались \(idle) \(Events.plural(idle, "день", "дня", "дней"))",
                    text: lesson.map {
                        "Последнее, на чём остановились, — «\($0.title)». Позовите: возвращаться на середину урока легче, чем начинать новый."
                    } ?? "Позовите ребёнка: первый урок ещё не начат.",
                    emoji: "🌙", urgent: true))
            }
        }

        if done >= all {
            out.append(HelpItem(
                id: "clear", title: "Семестр пройден целиком",
                text: "Все двенадцать уроков закрыты на три звезды. Следующий семестр мы ещё готовим.",
                emoji: "🏆", urgent: false))
        } else if let lesson, lesson.ready {
            let stage = stageNow(progress, lessonId: lesson.id)
            let (title, emoji, how) = howToHelp[stage] ?? ("Продолжить урок", "📘", "")
            let step = progress[lesson.id].step
            let where_ = stage == .build && step > 0 ? " Сейчас шаг \(step + 1)." : ""
            out.append(HelpItem(
                id: "stage",
                title: "\(title) · \(lesson.emoji) \(lesson.title)",
                text: how + where_,
                emoji: emoji, urgent: false))
        } else if let lesson {
            out.append(HelpItem(
                id: "soon", title: "Урок \(lesson.n) мы ещё готовим",
                text: "Всё, что открыто, ребёнок прошёл. «\(lesson.title)» появится обновлением — делать ничего не нужно.",
                emoji: "⏳", urgent: false))
        }

        // Печать. Каталог не привязан к урокам, и притворяться, будто деталь
        // нужна именно к третьему уроку, мы не будем: сказано то, что известно.
        if printable > 0 {
            out.append(HelpItem(
                id: "print", title: "Напечатать недостающие детали",
                text: "В каталоге \(printable) \(Events.plural(printable, "деталь", "детали", "деталей")): их печатают на 3D-принтере, если в наборе чего-то не хватает или деталь потерялась.",
                emoji: "🖨️", urgent: false))
        }

        return out.sorted { $0.urgent && !$1.urgent }
    }

    /// Секунды в «1 ч 20 мин». Часы у ребёнка редко, но семестр их накопит.
    static func duration(_ seconds: Int) -> String {
        let total = Int((Double(seconds) / 60).rounded())
        if total < 1 { return seconds > 0 ? "меньше минуты" : "—" }
        if total < 60 { return "\(total) мин" }
        let h = total / 60, m = total % 60
        return m > 0 ? "\(h) ч \(m) мин" : "\(h) ч"
    }
}
