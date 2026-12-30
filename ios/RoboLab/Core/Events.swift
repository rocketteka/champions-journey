import FirebaseFirestore
import Foundation
import Observation

/**
 Лента для родителя: что произошло у детей и когда.

 Одна лента на всю семью, а не по ленте на ребёнка. Родитель заходит не
 «посмотреть Алию», он заходит «что нового», и разделение по детям добавляет
 кликов, не добавляя смысла. Имя ребёнка стоит в самой строчке.

 Событие хранит структуру, а не готовую фразу: кто, что, какой урок, какое
 число. Текст собирается при показе (`EventText`). Так переименование ребёнка
 чинит и старые записи — а родитель переименовывает, это первое, что он делает.

 Что уходит уведомлением, а что живёт только в ленте. Уведомление имеет право
 прервать вечер родителя, поэтому его получают только события «ребёнок дошёл до
 конца»: урок целиком, рост героя, серия дней, семестр. Три части урока по
 отдельности остаются в ленте: три уведомления за один урок — это не
 прозрачность, а причина выключить уведомления совсем.
 */
enum EventKind: String {
    case stage, lesson, grew, streak, semester

    /// Достойно ли того, чтобы зажечь экран блокировки.
    var pushes: Bool { self != .stage }
}

struct FamilyEvent: Identifiable, Equatable {
    let id: String
    let childId: String
    let kind: EventKind
    let lessonId: String?
    let stage: String?
    /// Для `grew` — ступень героя, для `streak` — сколько дней подряд.
    let n: Int?
    let at: Date
    let read: Bool

    init?(id: String, data: [String: Any]) {
        guard let raw = data["kind"] as? String, let kind = EventKind(rawValue: raw) else { return nil }
        self.id = id
        self.kind = kind
        childId = data["childId"] as? String ?? ""
        lessonId = data["lessonId"] as? String
        stage = data["stage"] as? String
        n = data["n"] as? Int
        at = (data["at"] as? Timestamp)?.dateValue() ?? .now
        read = data["read"] as? Bool ?? false
    }
}

/// Готовая к показу строчка. Одна на ленту и на уведомление — чтобы родитель
/// не читал в двух местах две разные формулировки одного события.
struct EventText {
    let title: String
    let text: String
    let emoji: String
    /// Заметное подсвечиваем: урок целиком — не то же, что одна его часть.
    let big: Bool
}

enum Events {
    /// Серии отмечаем не каждый день, а на круглых числах — иначе это шум.
    static let streakMarks: Set<Int> = [3, 7, 14, 30, 60]

    static func ref(uid: String) -> CollectionReference {
        Firestore.firestore().collection("users").document(uid).collection("events")
    }

    /**
     Записать событие.

     Дубли отсекаем по смыслу, а не по времени: вернуться в пройденную часть
     урока ребёнок может сколько угодно раз, а строчек в ленте должно остаться
     столько, сколько настоящих достижений. Ключ документа детерминированный —
     из него же и складывается защита от повтора, без чтения перед записью.
     */
    static func record(
        uid: String,
        child: Child,
        kind: EventKind,
        lessonId: String? = nil,
        stage: LessonStage? = nil,
        n: Int? = nil
    ) {
        let childId = child.id
        var parts = [kind.rawValue, childId]
        if let lessonId { parts.append(lessonId) }
        if let stage { parts.append(stage.rawValue) }
        if let n { parts.append(String(n)) }
        let key = parts.joined(separator: "_")

        var data: [String: Any] = [
            "childId": childId,
            "kind": kind.rawValue,
            "at": FieldValue.serverTimestamp(),
            "read": false,
        ]
        // Кто записал. Функция рассылки исключит это устройство: здесь
        // уведомление уже показал `Notifier`, и пуш приехал бы дублем.
        if let source = PushToken.current { data["source"] = source }
        if let lessonId { data["lessonId"] = lessonId }
        if let stage { data["stage"] = stage.rawValue }
        if let n { data["n"] = n }

        let doc = ref(uid: uid).document(key)
        // Создаём только если ещё нет: повторный заход в урок ленту не трогает
        // и, что важнее, не шлёт второе уведомление о том же самом.
        doc.getDocument { snap, _ in
            guard snap?.exists != true else { return }
            doc.setData(data)
            guard kind.pushes else { return }
            let said = text(kind: kind, lessonId: lessonId, stage: stage, n: n, name: child.name)
            Notifier.deliver(key: key, title: said.title, body: said.text)
        }
    }

    static func markRead(uid: String, events: [FamilyEvent]) {
        let batch = Firestore.firestore().batch()
        for event in events where !event.read {
            batch.updateData(["read": true], forDocument: ref(uid: uid).document(event.id))
        }
        batch.commit()
    }

    /**
     Фразы намеренно без рода: «посмотрел» или «посмотрела» мы не знаем и
     спрашивать пол ребёнка ради подписи в ленте не станем. Отсюда «ролик
     посмотрен» вместо «посмотрела ролик» — суше, зато никогда не мимо.
     */
    static func describe(_ event: FamilyEvent, name: String) -> EventText {
        text(kind: event.kind,
             lessonId: event.lessonId,
             stage: event.stage.flatMap(LessonStage.init(rawValue:)),
             n: event.n,
             name: name)
    }

    /// Тот же текст, но из частей: уведомление собирается до того, как событие
    /// доедет до базы, и повторять формулировки во второй раз нельзя — разъедутся.
    static func text(
        kind: EventKind,
        lessonId: String?,
        stage: LessonStage?,
        n: Int?,
        name: String
    ) -> EventText {
        let lesson = lessonId.flatMap { Curriculum.lesson(id: $0) }
        let where_ = lesson.map { "«\($0.title)»" } ?? "урок"
        let emoji = lesson?.emoji ?? "📘"

        switch kind {
        case .stage:
            let what = switch stage {
            case .watch: "Ролик посмотрен"
            case .build: "Модель собрана"
            default: "Программа написана"
            }
            return EventText(title: what, text: "\(name) · \(where_)", emoji: emoji, big: false)
        case .lesson:
            return EventText(
                title: "Урок пройден целиком",
                text: "\(name) · \(where_) · три звезды из трёх",
                emoji: emoji, big: true)
        case .grew:
            let grown = Champions.stageName(n ?? 1)
            return EventText(
                title: "Герой вырос",
                text: "\(name) · ступень \(n ?? 1) из 5, \(grown.lowercased())",
                emoji: "🎖️", big: true)
        case .streak:
            let days = n ?? 0
            return EventText(
                title: "\(days) \(plural(days, "день", "дня", "дней")) подряд",
                text: "\(name) занимается без пропусков",
                emoji: "🔥", big: true)
        case .semester:
            return EventText(
                title: "Семестр пройден!",
                text: "\(name) · все двенадцать уроков",
                emoji: "🏆", big: true)
        }
    }

    /// Русский счёт: 1 день, 2 дня, 5 дней. Нужен и в ленте, и в сводке.
    static func plural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
        let mod100 = abs(n) % 100
        let mod10 = mod100 % 10
        if (11...14).contains(mod100) { return many }
        if mod10 == 1 { return one }
        if (2...4).contains(mod10) { return few }
        return many
    }
}
