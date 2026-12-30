import Foundation

/**
 Что ребёнок уже прошёл.

 Звёзды: по одной за каждую часть урока. Три звезды — урок пройден целиком.
 Считать их по качеству программы мы не умеем и не будем: ребёнок должен
 получать звезду за сделанное, а не за угаданное.

 Слияние устроено так, что конфликтов не бывает: части урока — логическое ИЛИ,
 шаг сборки — максимум. Обе операции коммутативны и идемпотентны, поэтому
 порядок прихода не важен и «кто последний, тот и прав» не случается. Ребёнок
 посмотрел ролик на планшете, а собрал в браузере — получит и то, и другое.

 Звезду можно только получить; отнять её слиянием нельзя.
 */

enum LessonStage: String, CaseIterable {
    case watch, build, code
}

struct LessonProgress: Equatable {
    var watch = false
    var build = false
    var code = false
    /// На каком шаге сборки остановились: урок длинный, за раз не собрать.
    var step = 0
    var homework = false

    var stars: Int { (watch ? 1 : 0) + (build ? 1 : 0) + (code ? 1 : 0) }
    var done: Bool { stars == 3 }

    func has(_ stage: LessonStage) -> Bool {
        switch stage {
        case .watch: return watch
        case .build: return build
        case .code: return code
        }
    }

    mutating func mark(_ stage: LessonStage) {
        switch stage {
        case .watch: watch = true
        case .build: build = true
        case .code: code = true
        }
    }

    func merged(with other: LessonProgress) -> LessonProgress {
        LessonProgress(
            watch: watch || other.watch,
            build: build || other.build,
            code: code || other.code,
            step: max(step, other.step),
            homework: homework || other.homework
        )
    }
}

struct Progress: Equatable {
    /// Родительский флаг `users/{uid}.unlockAll`: все уроки открыты (демо, показ,
    /// разработчик). Ставит админ; в карту прогресса не пишется.
    var unlockAll = false
    var lessons: [String: LessonProgress] = [:]

    subscript(lessonId: String) -> LessonProgress {
        get { lessons[lessonId] ?? LessonProgress() }
        set { lessons[lessonId] = newValue }
    }

    func stars(_ lessonId: String) -> Int { self[lessonId].stars }
    func isDone(_ lessonId: String) -> Bool {
        (Curriculum.lesson(id: lessonId)?.stageIds ?? LessonStage.allCases).allSatisfy { self[lessonId].has($0) }
    }

    /// Сколько уроков пройдено целиком — от этого растёт герой.
    var doneCount: Int {
        Curriculum.allLessons.filter { isDone($0.id) }.count
    }

    var totalStars: Int {
        Curriculum.allLessons.reduce(0) { $0 + stars($1.id) }
    }

    /**
     Урок открыт, если предыдущий пройден целиком. Первый открыт всегда.

     Замок тут не наказание, а стрелка: на карте из двенадцати одинаковых
     кружков ребёнок не знает, куда нажать, и нажимает в случайный.
     */
    func unlocked(_ n: Int, in course: Semester = Curriculum.semester) -> Bool {
        if unlockAll { return true }
        guard n > 1 else { return true }
        // Added lesson stages must not lock a lesson already visited.
        if let lesson = course.lessons.first(where: { $0.n == n }) {
            let saved = self[lesson.id]
            if saved.watch || saved.build || saved.code || saved.step > 0 { return true }
        }
        guard let previous = course.lessons.first(where: { $0.n == n - 1 }) else { return false }
        return isDone(previous.id)
    }

    /**
     Урок, который ребёнок может пройти прямо сейчас: открытый, незаконченный
     и с готовым содержимым.

     `ready` тут обязателен. Готов пока один урок из двенадцати, и без этой
     проверки ребёнок, закрывший первый, получал бы большую зелёную кнопку на
     второй — которого ещё нет. Нажатие открывало бы пустой урок, а это худший
     вид поломки: он выглядит как наказание за то, что ребёнок хорошо занимался.

     `nil` значит «сделал всё, что есть». Это не ошибка и не конец пути — это
     повод сказать, что дальше скоро.
     */
    var playableLessonN: Int? { playableLessonN(in: Curriculum.semester) }
    func playableLessonN(in course: Semester) -> Int? {
        course.lessons.first { unlocked($0.n, in: course) && !isDone($0.id) && $0.ready }?.n
    }

    /// Урок, на котором ребёнок стоит: первый незаконченный из открытых,
    /// даже если содержимое к нему ещё не приехало. Им отмечается место
    /// на карте, а не кнопка внизу.
    var currentLessonN: Int { currentLessonN(in: Curriculum.semester) }
    func currentLessonN(in course: Semester) -> Int {
        course.lessons.first { unlocked($0.n, in: course) && !isDone($0.id) }?.n ?? course.lessons.count
    }

    /// Следующая незакрытая часть урока — куда вести ребёнка при входе.
    func nextStage(_ lessonId: String) -> LessonStage {
        let p = self[lessonId]
        let stages = Curriculum.lesson(id: lessonId)?.stageIds ?? LessonStage.allCases
        return stages.first { !p.has($0) } ?? stages.last ?? .build
    }

    func merged(with other: Progress) -> Progress {
        var out = self
        for (id, incoming) in other.lessons {
            out.lessons[id] = (lessons[id] ?? LessonProgress()).merged(with: incoming)
        }
        return out
    }

    // MARK: - Firestore

    /// Так это лежит в `users/{uid}/children/{id}/progress/{semester}`.
    var firestoreMap: [String: Any] {
        var out: [String: Any] = [:]
        for (id, p) in lessons where p.stars > 0 || p.step > 0 || p.homework {
            var entry: [String: Any] = [:]
            if p.watch { entry["watch"] = true }
            if p.build { entry["build"] = true }
            if p.code { entry["code"] = true }
            if p.step > 0 { entry["step"] = p.step }
            if p.homework { entry["homework"] = true }
            out[id] = entry
        }
        return out
    }

    init(lessons: [String: LessonProgress] = [:]) {
        self.lessons = lessons
    }

    init(firestore map: [String: Any]) {
        for (id, raw) in map {
            guard let entry = raw as? [String: Any] else { continue }
            lessons[id] = LessonProgress(
                watch: entry["watch"] as? Bool ?? false,
                build: entry["build"] as? Bool ?? false,
                code: entry["code"] as? Bool ?? false,
                step: entry["step"] as? Int ?? 0,
                homework: entry["homework"] as? Bool ?? false
            )
        }
    }
}
