import FirebaseFirestore
import Foundation
import Observation

/**
 Сколько ребёнок на самом деле занимался.

 Это единственное число в родительском разделе, которое легко превратить в
 враньё, поэтому правила счёта важнее самого счётчика:

 1. **Считаем только открытое приложение.** Ушли в другое приложение или
    заблокировали экран — секундомер встаёт в тот же миг. Ребёнок сворачивает
    планшет и уходит обедать чаще, чем закрывает урок кнопкой.
 2. **Простой длиннее пяти минут не считается.** Порог не с потолка: на сборке
    ребёнок держит в руках детали и не трогает экран по две-три минуты — это
    настоящая работа, и вырезать её нельзя. А планшет, забытый включённым,
    за ночь принесёт восемь часов «учёбы» и убьёт доверие к цифре целиком.
 3. **Простой не досчитывается задним числом.** Вернулись через час — в копилку
    уйдут пять минут порога, а не час.

 Хранение — как у прогресса и по той же причине: один документ на семестр,
 внутри карты по дням и по урокам. Родителю нужны график за две недели и сумма
 по уроку, посекундная лента ему не нужна, а читается одним запросом.

 Записываем только через `increment`, никогда не перезаписью. Сложение
 коммутативно, поэтому два устройства в один день не затирают друг друга —
 та же логика, по которой в `Progress` части урока сливаются через ИЛИ.
 */
enum StudyTime {
    /// Дольше этого без единого касания — считаем, что ребёнок ушёл.
    static let idleLimit: TimeInterval = 5 * 60

    /// Локальный день, `2026-09-02`. Родитель думает днями своего часового пояса.
    static func day(_ date: Date = .now) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    static func ref(uid: String, childId: String, semester: String = Curriculum.semester.id) -> DocumentReference {
        Firestore.firestore()
            .collection("users").document(uid)
            .collection("children").document(childId)
            .collection("stats").document(semester)
    }

    /// Досылаем накопленное. Поля адресуем через `FieldPath`, а не строкой с
    /// точками: в идентификаторе урока дефис, и строковый путь про него врёт.
    static func add(uid: String, childId: String, lessonId: String, stage: LessonStage, seconds: TimeInterval) {
        let whole = Int(seconds.rounded())
        guard whole > 0 else { return }
        let inc = FieldValue.increment(Int64(whole))
        ref(uid: uid, childId: childId).setData([
            "days": [day(): inc],
            "lessons": [lessonId: [stage.rawValue: inc]],
            "total": inc,
            "updatedAt": FieldValue.serverTimestamp(),
        ], merge: true)
    }
}

/// Разобранная статистика одного ребёнка — то, что читает родительский экран.
struct StudyStats {
    /// Секунды по локальным дням: `["2026-09-02": 1840]`.
    var days: [String: Int] = [:]
    /// Секунды по уроку и части: `["mine-railway": ["build": 3650]]`.
    var lessons: [String: [String: Int]] = [:]
    var total: Int = 0

    init() {}

    init(_ data: [String: Any]) {
        days = data["days"] as? [String: Int] ?? [:]
        lessons = data["lessons"] as? [String: [String: Int]] ?? [:]
        total = data["total"] as? Int ?? 0
    }

    func seconds(lessonId: String) -> Int {
        (lessons[lessonId] ?? [:]).values.reduce(0, +)
    }

    /// Последние `count` дней подряд, включая пустые: дырка в графике — тоже факт.
    func lastDays(_ count: Int) -> [(day: Date, seconds: Int)] {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        return (0..<count).reversed().compactMap { back in
            guard let date = calendar.date(byAdding: .day, value: -back, to: today) else { return nil }
            return (date, days[StudyTime.day(date)] ?? 0)
        }
    }

    /// Сколько дней подряд занимается. Вчерашний день серию не рвёт: пропустить
    /// один день — обычная жизнь, а не срыв, и наказывать за это нечестно.
    var streak: Int {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        let has: (Int) -> Bool = { back in
            guard let date = calendar.date(byAdding: .day, value: -back, to: today) else { return false }
            return (days[StudyTime.day(date)] ?? 0) > 0
        }
        guard has(0) || has(1) else { return 0 }
        let from = has(0) ? 0 : 1
        var streak = 0
        while has(from + streak) { streak += 1 }
        return streak
    }

    var activeDays: Int { days.values.filter { $0 > 0 }.count }
}

/**
 Секундомер части урока.

 Живёт, пока открыт урок. Досылает накопленное каждые двадцать секунд, а не в
 конце: планшет уносят из класса и приложение убивают, не закрыв урок, и
 последние двадцать минут не должны пропадать вместе с ним.
 */
@Observable
final class StudyClock {
    private let uid: String
    private let childId: String
    private let lessonId: String
    private var stage: LessonStage

    private var since = Date.now
    private var touched = Date.now
    private var running = true
    private var timer: Timer?

    init(uid: String, childId: String, lessonId: String, stage: LessonStage) {
        self.uid = uid
        self.childId = childId
        self.lessonId = lessonId
        self.stage = stage
        timer = Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in
            self?.harvest()
        }
    }

    deinit {
        timer?.invalidate()
        // Без запуска таймера: объект уже уходит, дописываем синхронно.
        flush()
    }

    /// Ребёнок перешёл к другой части урока: закрываем отрезок и начинаем новый.
    func move(to next: LessonStage) {
        guard next != stage else { return }
        harvest()
        stage = next
    }

    /// Любое касание — знак, что ребёнок здесь.
    func touch() {
        let now = Date.now
        // Вернулись после долгого простоя: сначала закрываем прошлый отрезок
        // порогом, иначе весь простой уедет в копилку одним куском.
        if now.timeIntervalSince(touched) > StudyTime.idleLimit {
            harvest()
            since = now
        }
        touched = now
    }

    func pause() {
        guard running else { return }
        harvest()
        running = false
    }

    func resume() {
        guard !running else { return }
        since = .now
        touched = .now
        running = true
    }

    func flush() {
        harvest()
    }

    /// Забираем натикавшее и начинаем отсчёт заново. Простой обрезаем порогом.
    private func harvest() {
        guard running else { return }
        let now = Date.now
        let elapsed = now.timeIntervalSince(since)
        let allowed = max(0, touched.addingTimeInterval(StudyTime.idleLimit).timeIntervalSince(since))
        let counted = min(elapsed, allowed)
        since = now
        guard counted >= 1 else { return }
        StudyTime.add(uid: uid, childId: childId, lessonId: lessonId, stage: stage, seconds: counted)
    }
}
